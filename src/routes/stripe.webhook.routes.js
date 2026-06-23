const express = require("express");
const path = require("path");
const pool = require(path.join(__dirname, "..", "..", "db", "pool"));
const stripe = require("../lib/stripe");

const router = express.Router();

router.post(
  "/",
  express.raw({ type: "*/*" }),
  async (req, res) => {
    const signature = req.headers["stripe-signature"];

    if (!signature) {
      return res.status(400).send("Webhook Error: No stripe-signature header value was provided.");
    }

    let event;

    try {
      event = stripe.webhooks.constructEvent(
        req.body,
        signature,
        process.env.STRIPE_WEBHOOK_SECRET
      );
    } catch (err) {
      console.error("Stripe webhook signature verification failed:", err.message);
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const existingEvent = await client.query(
        `
        SELECT id, processed
        FROM stripe_webhook_events
        WHERE id = $1
        `,
        [event.id]
      );

      if (existingEvent.rowCount > 0) {
        await client.query("COMMIT");

        return res.json({
          received: true,
          duplicate: true,
        });
      }

      await client.query(
        `
        INSERT INTO stripe_webhook_events (id, type, processed)
        VALUES ($1, $2, FALSE)
        `,
        [event.id, event.type]
      );

      if (event.type === "checkout.session.completed") {
        const session = event.data.object;

        const orderId =
          session.metadata?.orderId || session.client_reference_id;

        if (!orderId) {
          throw new Error("Stripe session missing orderId");
        }

        const orderResult = await client.query(
          `
          SELECT id, status
          FROM orders
          WHERE id = $1
          FOR UPDATE
          `,
          [orderId]
        );

        const order = orderResult.rows[0];

        if (!order) {
          throw new Error(`Order not found for Stripe session: ${session.id}`);
        }

        if (order.status === "PENDING") {
          await client.query(
            `
            UPDATE orders
            SET status = 'PAID',
                stripe_checkout_session_id = $1,
                stripe_payment_intent_id = $2,
                paid_at = NOW(),
                updated_at = NOW()
            WHERE id = $3
            `,
            [
              session.id,
              session.payment_intent || null,
              order.id,
            ]
          );
        }
      }

      await client.query(
        `
        UPDATE stripe_webhook_events
        SET processed = TRUE,
            processed_at = NOW()
        WHERE id = $1
        `,
        [event.id]
      );

      await client.query("COMMIT");

      res.json({
        received: true,
      });
    } catch (err) {
      await client.query("ROLLBACK");
      console.error("Stripe webhook processing failed:", err);

      res.status(500).json({
        received: false,
        error: "WebhookProcessingFailed",
      });
    } finally {
      client.release();
    }
  }
);

module.exports = router;