const express = require("express");
const pool = require("../../db/pool");
const asyncHandler = require("../lib/asyncHandler");
const requireAuth = require("../middlewares/requireAuth");
const requireRole = require("../middlewares/requireRole");

const router = express.Router();

function parsePositiveInt(value, fallback = null) {
  const n = Number(value);

  if (!Number.isInteger(n) || n <= 0) {
    return fallback;
  }

  return n;
}

function parseInteger(value) {
  const n = Number(value);

  if (!Number.isInteger(n)) {
    return null;
  }

  return n;
}

// POST /admin/inventory/products/:id/adjust
router.post(
  "/products/:id/adjust",
  requireAuth,
  requireRole("ADMIN", "STAFF"),
  asyncHandler(async (req, res) => {
    const productId = parsePositiveInt(req.params.id);
    const quantityDelta = parseInteger(req.body.quantityDelta);
    const reason = req.body.reason ? String(req.body.reason).trim() : null;

    if (!productId) {
      return res.status(400).json({
        ok: false,
        error: "ValidProductIdRequired",
      });
    }

    if (!quantityDelta || quantityDelta === 0) {
      return res.status(400).json({
        ok: false,
        error: "QuantityDeltaMustBeNonZeroInteger",
      });
    }

    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const productExists = await client.query(
        `
        SELECT id
        FROM products
        WHERE id = $1
        FOR UPDATE
        `,
        [productId]
      );

      if (productExists.rowCount === 0) {
        await client.query("ROLLBACK");

        return res.status(404).json({
          ok: false,
          error: "ProductNotFound",
        });
      }

      const updatedProduct = await client.query(
        `
        UPDATE products
        SET stock_quantity = stock_quantity + $1,
            updated_at = NOW()
        WHERE id = $2
          AND stock_quantity + $1 >= 0
        RETURNING
          id,
          name,
          sku,
          stock_quantity,
          updated_at
        `,
        [quantityDelta, productId]
      );

      if (updatedProduct.rowCount === 0) {
        await client.query("ROLLBACK");

        return res.status(400).json({
          ok: false,
          error: "StockCannotGoBelowZero",
        });
      }

      await client.query(
        `
        INSERT INTO inventory_movements (
          product_id,
          type,
          quantity_delta,
          reason,
          created_by
        )
        VALUES ($1, 'ADMIN_ADJUSTMENT', $2, $3, $4)
        `,
        [productId, quantityDelta, reason, req.user.id]
      );

      await client.query("COMMIT");

      res.json({
        ok: true,
        product: updatedProduct.rows[0],
      });
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  })
);

// GET /admin/inventory/movements
router.get(
  "/movements",
  requireAuth,
  requireRole("ADMIN", "STAFF"),
  asyncHandler(async (req, res) => {
    const productId = req.query.productId
      ? parsePositiveInt(req.query.productId)
      : null;

    const page = parsePositiveInt(req.query.page, 1);
    const limit = Math.min(parsePositiveInt(req.query.limit, 20), 100);
    const offset = (page - 1) * limit;

    const conditions = [];
    const values = [];
    let index = 1;

    if (productId) {
      conditions.push(`im.product_id = $${index}`);
      values.push(productId);
      index++;
    }

    const whereSQL = conditions.length
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    const countResult = await pool.query(
      `
      SELECT COUNT(*)::int AS total
      FROM inventory_movements im
      ${whereSQL}
      `,
      values
    );

    const movementValues = [...values, limit, offset];

    const movementsResult = await pool.query(
      `
      SELECT
        im.id,
        im.product_id,
        p.name AS product_name,
        p.sku AS product_sku,
        im.order_id,
        im.type,
        im.quantity_delta,
        im.reason,
        im.created_by,
        u.email AS created_by_email,
        im.created_at
      FROM inventory_movements im
      JOIN products p ON p.id = im.product_id
      LEFT JOIN users u ON u.id = im.created_by
      ${whereSQL}
      ORDER BY im.created_at DESC
      LIMIT $${index} OFFSET $${index + 1}
      `,
      movementValues
    );

    res.json({
      ok: true,
      page,
      limit,
      total: countResult.rows[0].total,
      totalPages: Math.ceil(countResult.rows[0].total / limit),
      movements: movementsResult.rows,
    });
  })
);

module.exports = router;