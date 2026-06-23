const express = require("express");
const pool = require("../../db/pool");
const asyncHandler = require("../lib/asyncHandler");
const requireAuth = require("../middlewares/requireAuth");
const { getOrderById, listOrdersForUser } = require("../lib/orders");

const router = express.Router();

function parsePositiveInt(value, fallback) {
  const n = Number(value);

  if (!Number.isInteger(n) || n <= 0) {
    return fallback;
  }

  return n;
}

function isAdminOrStaff(user) {
  return user.role === "ADMIN" || user.role === "STAFF";
}

// POST /orders
router.post(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const items = req.body.items;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        ok: false,
        error: "OrderItemsRequired",
      });
    }

    const mergedItems = new Map();

    for (const item of items) {
      const productId = Number(item.productId);
      const quantity = Number(item.quantity);

      if (!Number.isInteger(productId) || productId <= 0) {
        return res.status(400).json({
          ok: false,
          error: "InvalidProductId",
        });
      }

      if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 99) {
        return res.status(400).json({
          ok: false,
          error: "InvalidQuantity",
        });
      }

      mergedItems.set(productId, (mergedItems.get(productId) || 0) + quantity);
    }

    const normalizedItems = Array.from(mergedItems.entries()).map(
      ([productId, quantity]) => ({ productId, quantity })
    );

    const productIds = normalizedItems.map((item) => item.productId);

    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const productsResult = await client.query(
        `
        SELECT id, name, sku, price_cents, currency, stock_quantity
          FROM products
          WHERE id = ANY($1::int[])
          AND is_active = TRUE
          FOR UPDATE
        `,
        [productIds]
      );

      if (productsResult.rowCount !== productIds.length) {
        await client.query("ROLLBACK");

        return res.status(400).json({
          ok: false,
          error: "OneOrMoreProductsAreInvalidOrInactive",
        });
      }

      const productById = new Map(
        productsResult.rows.map((product) => [product.id, product])
      );
      for (const item of normalizedItems) {
  const product = productById.get(item.productId);

  if (product.stock_quantity < item.quantity) {
    await client.query("ROLLBACK");

    return res.status(400).json({
      ok: false,
      error: "InsufficientStock",
      productId: item.productId,
      availableStock: product.stock_quantity,
      requestedQuantity: item.quantity,
    });
  }
}

      const currency = productsResult.rows[0].currency;

      const hasDifferentCurrency = productsResult.rows.some(
        (product) => product.currency !== currency
      );

      if (hasDifferentCurrency) {
        await client.query("ROLLBACK");

        return res.status(400).json({
          ok: false,
          error: "AllProductsMustHaveSameCurrency",
        });
      }

      let totalCents = 0;

      for (const item of normalizedItems) {
        const product = productById.get(item.productId);
        totalCents += product.price_cents * item.quantity;
      }

      const orderResult = await client.query(
        `
        INSERT INTO orders (user_id, status, currency, total_cents)
        VALUES ($1, 'PENDING', $2, $3)
        RETURNING id
        `,
        [req.user.id, currency, totalCents]
      );

      const orderId = orderResult.rows[0].id;

      for (const item of normalizedItems) {
        const product = productById.get(item.productId);
        const lineTotalCents = product.price_cents * item.quantity;

        await client.query(
          `
          INSERT INTO order_items (
            order_id,
            product_id,
            product_name,
            product_sku,
            unit_price_cents,
            quantity,
            line_total_cents
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7)
          `,
          [
            orderId,
            product.id,
            product.name,
            product.sku,
            product.price_cents,
            item.quantity,
            lineTotalCents,
          ]
        );

        const stockUpdate = await client.query(
          `
          UPDATE products
          SET stock_quantity = stock_quantity - $1,
              updated_at = NOW()
          WHERE id = $2
            AND stock_quantity >= $1
          RETURNING id, stock_quantity
          `,
          [item.quantity, product.id]
        );

        if (stockUpdate.rowCount === 0) {
          await client.query("ROLLBACK");

          return res.status(400).json({
            ok: false,
            error: "InsufficientStock",
            productId: product.id,
          });
        }

        await client.query(
          `
          INSERT INTO inventory_movements (
            product_id,
            order_id,
            type,
            quantity_delta,
            reason,
            created_by
          )
          VALUES ($1, $2, 'ORDER_RESERVED', $3, $4, $5)
          `,
          [
            product.id,
            orderId,
            -item.quantity,
            `Stock reserved for order #${orderId}`,
            req.user.id,
          ]
        );
      }

      await client.query("COMMIT");

      const order = await getOrderById(orderId);

      res.status(201).json({
        ok: true,
        order,
      });
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  })
);

// GET /orders/me
router.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const page = parsePositiveInt(req.query.page, 1);
    const limit = Math.min(parsePositiveInt(req.query.limit, 10), 50);

    const result = await listOrdersForUser(req.user.id, page, limit);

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

// GET /orders/:id
router.get(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const order = await getOrderById(req.params.id);

    if (!order) {
      return res.status(404).json({
        ok: false,
        error: "OrderNotFound",
      });
    }

    const ownsOrder = order.user_id === req.user.id;

    if (!ownsOrder && !isAdminOrStaff(req.user)) {
      return res.status(403).json({
        ok: false,
        error: "Forbidden",
      });
    }

    res.json({
      ok: true,
      order,
    });
  })
);

module.exports = router;