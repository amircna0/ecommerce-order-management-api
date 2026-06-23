const express = require("express");
const pool = require("../../db/pool");
const stripe = require("../lib/stripe");
const asyncHandler = require("../lib/asyncHandler");
const requireAuth = require("../middlewares/requireAuth");

const router = express.Router();

function parsePositiveInt(value) {
  const n = Number(value);

  if (!Number.isInteger(n) || n <= 0) {
    return null;
  }

  return n;
}

// POST /checkout/create-session
router.post(
  "/create-session",
  requireAuth,
  asyncHandler(async (req, res) => {
    const orderId = parsePositiveInt(req.body.orderId);

    if (!orderId) {
      return res.status(400).json({
        ok: false,
        error: "ValidOrderIdRequired",
      });
    }

    const orderResult = await pool.query(
      `
      SELECT
        id,
        user_id,
        status,
        currency,
        total_cents
      FROM orders
      WHERE id = $1
      `,
      [orderId]
    );

    const order = orderResult.rows[0];

    if (!order) {
      return res.status(404).json({
        ok: false,
        error: "OrderNotFound",
      });
    }

    if (order.user_id !== req.user.id) {
      return res.status(403).json({
        ok: false,
        error: "Forbidden",
      });
    }

    if (order.status !== "PENDING") {
      return res.status(400).json({
        ok: false,
        error: "OnlyPendingOrdersCanBePaid",
      });
    }

    const itemsResult = await pool.query(
      `
      SELECT
        id,
        product_id,
        product_name,
        product_sku,
        unit_price_cents,
        quantity,
        line_total_cents
      FROM order_items
      WHERE order_id = $1
      ORDER BY id ASC
      `,
      [order.id]
    );

    const items = itemsResult.rows;

    if (items.length === 0) {
      return res.status(400).json({
        ok: false,
        error: "OrderHasNoItems",
      });
    }

    const lineItems = items.map((item) => ({
      price_data: {
        currency: order.currency.toLowerCase(),
        product_data: {
          name: item.product_name,
          metadata: {
            productId: item.product_id ? String(item.product_id) : "",
            sku: item.product_sku || "",
          },
        },
        unit_amount: item.unit_price_cents,
      },
      quantity: item.quantity,
    }));

    const clientUrl = process.env.CLIENT_URL || "http://localhost:3000";

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      client_reference_id: String(order.id),
      metadata: {
        orderId: String(order.id),
        userId: String(req.user.id),
      },
      line_items: lineItems,
      success_url: `${clientUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}&order_id=${order.id}`,
      cancel_url: `${clientUrl}/checkout/cancel?order_id=${order.id}`,
    });

    await pool.query(
      `
      UPDATE orders
      SET stripe_checkout_session_id = $1,
          updated_at = NOW()
      WHERE id = $2
      `,
      [session.id, order.id]
    );

    res.json({
      ok: true,
      checkoutUrl: session.url,
      sessionId: session.id,
    });
  })
);

module.exports = router;