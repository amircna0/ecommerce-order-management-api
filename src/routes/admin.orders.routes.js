const express = require("express");
const pool = require("../../db/pool");
const asyncHandler = require("../lib/asyncHandler");
const requireAuth = require("../middlewares/requireAuth");
const requireRole = require("../middlewares/requireRole");
const { getOrderById, listAllOrders } = require("../lib/orders");
const { releaseInventoryForOrder } = require("../lib/inventory");
const stripe = require("../lib/stripe");
const router = express.Router();

function parsePositiveInt(value, fallback) {
  const n = Number(value);

  if (!Number.isInteger(n) || n <= 0) {
    return fallback;
  }

  return n;
}

// GET /admin/orders
router.get(
  "/orders",
  requireAuth,
  requireRole("ADMIN", "STAFF"),
  asyncHandler(async (req, res) => {
    const page = parsePositiveInt(req.query.page, 1);
    const limit = Math.min(parsePositiveInt(req.query.limit, 10), 50);

    const result = await listAllOrders(page, limit);

    res.json({
      ok: true,
      page,
      limit,
      total: result.total,
      totalPages: Math.ceil(result.total / limit),
      orders: result.orders,
    });
  })
);

// GET /admin/orders/:id
router.get(
  "/orders/:id",
  requireAuth,
  requireRole("ADMIN", "STAFF"),
  asyncHandler(async (req, res) => {
    const order = await getOrderById(req.params.id);

    if (!order) {
      return res.status(404).json({
        ok: false,
        error: "OrderNotFound",
      });
    }

    res.json({
      ok: true,
      order,
    });
  })
);


// PATCH /admin/orders/:id/cancel
router.patch(
  "/orders/:id/cancel",
  requireAuth,
  requireRole("ADMIN", "STAFF"),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const reason = req.body.reason
      ? String(req.body.reason).trim()
      : "Order cancelled by admin";

    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const orderResult = await client.query(
        `
        SELECT id, status, inventory_released
        FROM orders
        WHERE id = $1
        FOR UPDATE
        `,
        [id]
      );

      const order = orderResult.rows[0];

      if (!order) {
        await client.query("ROLLBACK");

        return res.status(404).json({
          ok: false,
          error: "OrderNotFound",
        });
      }

      if (order.status !== "PENDING") {
        await client.query("ROLLBACK");

        return res.status(400).json({
          ok: false,
          error: "OnlyPendingOrdersCanBeCancelled",
        });
      }

      await client.query(
        `
        UPDATE orders
        SET status = 'CANCELLED',
            cancelled_at = NOW(),
            updated_at = NOW()
        WHERE id = $1
        `,
        [order.id]
      );

      await releaseInventoryForOrder(client, order.id, req.user.id, reason);

      await client.query("COMMIT");

      const updatedOrder = await getOrderById(order.id);

      res.json({
        ok: true,
        order: updatedOrder,
      });
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  })
);

// POST /admin/orders/:id/refund
router.post(
  "/orders/:id/refund",
  requireAuth,
  requireRole("ADMIN", "STAFF"),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const reason = req.body.reason
      ? String(req.body.reason).trim()
      : "Refunded by admin";

    const orderBeforeRefund = await getOrderById(id);

    if (!orderBeforeRefund) {
      return res.status(404).json({
        ok: false,
        error: "OrderNotFound",
      });
    }

    if (orderBeforeRefund.status !== "PAID") {
      return res.status(400).json({
        ok: false,
        error: "OnlyPaidOrdersCanBeRefunded",
      });
    }

    let stripeRefundId = null;

    if (orderBeforeRefund.stripe_payment_intent_id) {
      const refund = await stripe.refunds.create({
        payment_intent: orderBeforeRefund.stripe_payment_intent_id,
        metadata: {
          orderId: String(orderBeforeRefund.id),
          refundedBy: String(req.user.id),
        },
      });

      stripeRefundId = refund.id;
    }

    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const orderResult = await client.query(
        `
        SELECT id, status, inventory_released
        FROM orders
        WHERE id = $1
        FOR UPDATE
        `,
        [id]
      );

      const order = orderResult.rows[0];

      if (!order) {
        await client.query("ROLLBACK");

        return res.status(404).json({
          ok: false,
          error: "OrderNotFound",
        });
      }

      if (order.status !== "PAID") {
        await client.query("ROLLBACK");

        return res.status(400).json({
          ok: false,
          error: "OnlyPaidOrdersCanBeRefunded",
        });
      }

      await client.query(
        `
        UPDATE orders
        SET status = 'REFUNDED',
            stripe_refund_id = $1,
            refunded_at = NOW(),
            updated_at = NOW()
        WHERE id = $2
        `,
        [stripeRefundId, order.id]
      );

      await releaseInventoryForOrder(client, order.id, req.user.id, reason);

      await client.query("COMMIT");

      const updatedOrder = await getOrderById(order.id);

      res.json({
        ok: true,
        order: updatedOrder,
      });
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  })
);


module.exports = router;