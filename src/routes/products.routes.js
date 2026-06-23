const { z } = require("zod");
const validate = require("../middlewares/validate");
const express = require('express')
const pool = require('../../db/pool');
const asyncHandler = require('../lib/asyncHandler');
const requireAuth = require('../middlewares/requireAuth');
const requireRole = require('../middlewares/requireRole');

const router = express.Router();

const createProductSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().optional().nullable(),
    priceCents: z.number().int().nonnegative(),
    currency: z.string().trim().length(3).default("USD"),
    sku: z.string().trim().optional().nullable(),
    categoryId: z.number().int().positive().optional().nullable(),
    isActive: z.boolean().optional(),
    stockQuantity: z.number().int().nonnegative().optional(),
  }),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

function normalizeString(value) {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  return trimmed.length ? trimmed : null;
}

function isValidName(name) {
  return typeof name === "string" && name.trim().length >= 2 && name.trim().length <= 120;
}

function isValidPriceCents(priceCents) {
  return Number.isInteger(priceCents) && priceCents >= 0;
}

function isValidCurrency(currency) {
  return typeof currency === "string" && currency.trim().length === 3;
}

function parsePositiveInt(value, fallback) {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) return fallback;
  return n;
}

function parseBoolean(value) {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return null;
}

async function categoryExists(categoryId) {
  if (categoryId === null || categoryId === undefined) return true;

  const result = await pool.query("SELECT id FROM categories WHERE id = $1", [categoryId]);
  return result.rowCount > 0;
}

async function getProductById(id, includeInactive = false) {
  const conditions = ["p.id = $1"];
  const values = [id];

  if (!includeInactive) {
    conditions.push("p.is_active = TRUE");
  }

  const result = await pool.query(
    `
    SELECT
      p.id,
      p.name,
      p.description,
      p.price_cents,
      p.currency,
      p.sku,
      p.stock_quantity,
      p.is_active,
      p.category_id,
      c.name AS category_name,
      p.created_at,
      p.updated_at
    FROM products p
    LEFT JOIN categories c ON c.id = p.category_id
    WHERE ${conditions.join(" AND ")}
    `,
    values
  );

  return result.rows[0] || null;
}

// GET /products
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const page = parsePositiveInt(req.query.page, 1);
    const limit = Math.min(parsePositiveInt(req.query.limit, 10), 50);
    const offset = (page - 1) * limit;

    const search = normalizeString(req.query.q);
    const categoryId = req.query.categoryId ? Number(req.query.categoryId) : null;

    const conditions = ["p.is_active = TRUE"];
    const values = [];
    let index = 1;

    if (search) {
      conditions.push(`LOWER(p.name) LIKE LOWER($${index})`);
      values.push(`%${search}%`);
      index += 1;
    }

    if (categoryId) {
      conditions.push(`p.category_id = $${index}`);
      values.push(categoryId);
      index += 1;
    }

    const whereSQL = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const countResult = await pool.query(
      `
      SELECT COUNT(*)::int AS total
      FROM products p
      ${whereSQL}
      `,
      values
    );

    values.push(limit);
    values.push(offset);

    const productsResult = await pool.query(
      `
      SELECT
        p.id,
        p.name,
        p.description,
        p.price_cents,
        p.stock_quantity,
        p.currency,
        p.sku,
        p.is_active,
        p.category_id,
        c.name AS category_name,
        p.created_at,
        p.updated_at
      FROM products p
      LEFT JOIN categories c ON c.id = p.category_id
      ${whereSQL}
      ORDER BY p.created_at DESC
      LIMIT $${index} OFFSET $${index + 1}
      `,
      values
    );

    res.json({
      ok: true,
      page,
      limit,
      total: countResult.rows[0].total,
      products: productsResult.rows,
    });
  })
);

// GET /products/:id
router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const product = await getProductById(req.params.id);

    if (!product) {
      return res.status(404).json({
        ok: false,
        error: "ProductNotFound",
      });
    }

    res.json({
      ok: true,
      product,
    });
  })
);

// POST /products
router.post(
  "/",
  requireAuth,
  requireRole("ADMIN", "STAFF"),
  validate(createProductSchema),
  asyncHandler(async (req, res) => {
    console.log('DEBUG /products POST headers:', req.headers['content-type']);
    console.log('DEBUG /products POST body:', req.body);
    const body = req.body || {};
    const name = normalizeString(body.name);
    const description = normalizeString(body.description);
    const priceCents = Number(body.priceCents);
    const currency = normalizeString(body.currency) || "USD";
    const sku = normalizeString(body.sku);
    const categoryId = body.categoryId === undefined ? null : body.categoryId;
    const isActive = body.isActive === undefined ? true : Boolean(body.isActive);
    const stockQuantity =
      body.stockQuantity === undefined ? 0 : Number(body.stockQuantity);
    if (!isValidName(name)) {
      return res.status(400).json({
        ok: false,
        error: "ProductNameMustBeBetween2And120Characters",
      });
    }
    if (!Number.isInteger(stockQuantity) || stockQuantity < 0) {
  return res.status(400).json({
    ok: false,
    error: "StockQuantityMustBeNonNegativeInteger",
    });
  }

    if (!isValidPriceCents(priceCents)) {
      return res.status(400).json({
        ok: false,
        error: "PriceCentsMustBeNonNegativeInteger",
      });
    }

    if (!isValidCurrency(currency)) {
      return res.status(400).json({
        ok: false,
        error: "CurrencyMustBe3Characters",
      });
    }

    const categoryOk = await categoryExists(categoryId);
    if (!categoryOk) {
      return res.status(400).json({
        ok: false,
        error: "CategoryDoesNotExist",
      });
    }

    try {
      const result = await pool.query(
        `
        INSERT INTO products (
         name,
        description,
        price_cents,
        currency,
        sku,
        category_id,
        is_active,
        stock_quantity
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id
        `,
        [name,
        description,
        priceCents,
        currency.toUpperCase(),
        sku,
        categoryId,
        isActive,
        stockQuantity,]
      );

      const product = await getProductById(result.rows[0].id, true);

      res.status(201).json({
        ok: true,
        product,
      });
    } catch (err) {
      if (err.code === "23505") {
        return res.status(409).json({
          ok: false,
          error: "ProductWithThisSkuAlreadyExists",
        });
      }

      throw err;
    }
  })
);

// PATCH /products/:id
router.patch(
  "/:id",
  requireAuth,
  requireRole("ADMIN", "STAFF"),
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const updates = {};

    if (req.body.name !== undefined) {
      const name = normalizeString(req.body.name);
      if (!isValidName(name)) {
        return res.status(400).json({
          ok: false,
          error: "ProductNameMustBeBetween2And120Characters",
        });
      }
      updates.name = name;
    }

    if (req.body.description !== undefined) {
      updates.description = normalizeString(req.body.description);
    }

    if (req.body.priceCents !== undefined) {
      const priceCents = Number(req.body.priceCents);
      if (!isValidPriceCents(priceCents)) {
        return res.status(400).json({
          ok: false,
          error: "PriceCentsMustBeNonNegativeInteger",
        });
      }
      updates.price_cents = priceCents;
    }

    if (req.body.currency !== undefined) {
      const currency = normalizeString(req.body.currency);
      if (!isValidCurrency(currency)) {
        return res.status(400).json({
          ok: false,
          error: "CurrencyMustBe3Characters",
        });
      }
      updates.currency = currency.toUpperCase();
    }

    if (req.body.sku !== undefined) {
      updates.sku = normalizeString(req.body.sku);
    }

    if (req.body.categoryId !== undefined) {
      const categoryId = req.body.categoryId === null ? null : Number(req.body.categoryId);

      const categoryOk = await categoryExists(categoryId);
      if (!categoryOk) {
        return res.status(400).json({
          ok: false,
          error: "CategoryDoesNotExist",
        });
      }

      updates.category_id = categoryId;
    }

    if (req.body.isActive !== undefined) {
      const parsed = parseBoolean(req.body.isActive);
      if (parsed === null) {
        return res.status(400).json({
          ok: false,
          error: "IsActiveMustBeBoolean",
        });
      }

      updates.is_active = parsed;
    }

    updates.updated_at = new Date();

    const keys = Object.keys(updates);

    if (keys.length === 1 && keys[0] === "updated_at") {
      const product = await getProductById(id, true);

      if (!product) {
        return res.status(404).json({
          ok: false,
          error: "ProductNotFound",
        });
      }

      return res.json({
        ok: true,
        product,
      });
    }

    const setClauses = keys.map((key, index) => `${key} = $${index + 1}`);
    const values = keys.map((key) => updates[key]);

    values.push(id);

    try {
      const result = await pool.query(
        `
        UPDATE products
        SET ${setClauses.join(", ")}
        WHERE id = $${values.length}
        RETURNING id
        `,
        values
      );

      if (result.rowCount === 0) {
        return res.status(404).json({
          ok: false,
          error: "ProductNotFound",
        });
      }

      const product = await getProductById(id, true);

      res.json({
        ok: true,
        product,
      });
    } catch (err) {
      if (err.code === "23505") {
        return res.status(409).json({
          ok: false,
          error: "ProductWithThisSkuAlreadyExists",
        });
      }

      throw err;
    }
  })
);

// DELETE /products/:id
router.delete(
  "/:id",
  requireAuth,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const result = await pool.query(
      `
      UPDATE products
      SET is_active = FALSE, updated_at = NOW()
      WHERE id = $1
      RETURNING id
      `,
      [id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        ok: false,
        error: "ProductNotFound",
      });
    }

    const product = await getProductById(id, true);

    res.json({
      ok: true,
      deletedProduct: product,
    });
  })
);

module.exports = router;