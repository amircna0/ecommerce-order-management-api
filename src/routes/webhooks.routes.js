const express = require("express");
const pool = require("../../db/pool");
const stripe = require("../lib/stripe");
const asyncHandler = require("../lib/asyncHandler");

const router = express.Router();

// POST /webhooks/stripe
router.post(
  "/stripe",
  express.raw({ type: "application/json" }),
  asyncHandler(async (req, res) => {
    const sig = req.headers["stripe-signature"];
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

    if (!webhookSecret) {
      console.error("STRIPE_WEBHOOK_SECRET is missing");
      return res.status(500).send("Webhook configuration error");
    }

    let event;
    try {
      event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
    } catch (err) {
      console.error("Webhook signature verification failed:", err.message);
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    try {
      switch (event.type) {
        case "checkout.session.completed": {
          const session = event.data.object;
          const orderId = session.metadata && Number(session.metadata.orderId);
          const paymentIntentId = session.payment_intent || null;

          if (orderId) {
            await pool.query(
              `
              UPDATE orders
              SET status = 'PAID',
                  stripe_payment_intent_id = $1,
                  paid_at = NOW(),
                  updated_at = NOW()
              WHERE id = $2
              `,
              [paymentIntentId, orderId]
            );
          }

          break;
        }

        default:
          console.log("Unhandled Stripe event type:", event.type);
      }

      res.json({ received: true });
    } catch (err) {
      console.error("Error handling webhook event:", err);
      res.status(500).send(`Handler error: ${err.message}`);
    }
  })
);

module.exports = router;
