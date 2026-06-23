const express = require("express");
const pool = require("../../db/pool");
const asyncHandler = require("../lib/asyncHandler");
const requireAuth = require("../middlewares/requireAuth");
const requireRole = require("../middlewares/requireRole");

const router = express.Router();

function normalizeName(name) {
  return String(name || "").trim();
}

function isValidCategoryName(name) {
  return typeof name === "string" && name.trim().length >= 2 && name.trim().length <= 80;
}

// GET /categories
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const result = await pool.query(`
      SELECT id, name, created_at
      FROM categories
      ORDER BY name ASC
    `);

    res.json({
      ok: true,
      categories: result.rows,
    });
  })
);

// GET /categories/:id
router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const result = await pool.query(
      `
      SELECT id, name, created_at
      FROM categories
      WHERE id = $1
      `,
      [id]
    );

    const category = result.rows[0];

    if (!category) {
      return res.status(404).json({
        ok: false,
        error: "CategoryNotFound",
      });
    }

    res.json({
      ok: true,
      category,
    });
  })
);

// POST /categories
router.post(
  "/",
  requireAuth,
  requireRole("ADMIN", "STAFF"),
  asyncHandler(async (req, res) => {
    const name = normalizeName(req.body.name);

    if (!isValidCategoryName(name)) {
      return res.status(400).json({
        ok: false,
        error: "CategoryNameMustBeBetween2And80Characters",
      });
    }

    const result = await pool.query(
      `
      INSERT INTO categories (name)
      VALUES ($1)
      RETURNING id, name, created_at
      `,
      [name]
    );

    res.status(201).json({
      ok: true,
      category: result.rows[0],
    });
  })
);

// PATCH /categories/:id
router.patch(
  "/:id",
  requireAuth,
  requireRole("ADMIN", "STAFF"),
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const name = normalizeName(req.body.name);

    if (!isValidCategoryName(name)) {
      return res.status(400).json({
        ok: false,
        error: "CategoryNameMustBeBetween2And80Characters",
      });
    }

    const result = await pool.query(
      `
      UPDATE categories
      SET name = $1
      WHERE id = $2
      RETURNING id, name, created_at
      `,
      [name, id]
    );

    const category = result.rows[0];

    if (!category) {
      return res.status(404).json({
        ok: false,
        error: "CategoryNotFound",
      });
    }

    res.json({
      ok: true,
      category,
    });
  })
);

// DELETE /categories/:id
router.delete(
  "/:id",
  requireAuth,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const result = await pool.query(
      `
      DELETE FROM categories
      WHERE id = $1
      RETURNING id, name, created_at
      `,
      [id]
    );

    const category = result.rows[0];

    if (!category) {
      return res.status(404).json({
        ok: false,
        error: "CategoryNotFound",
      });
    }

    res.json({
      ok: true,
      deletedCategory: category,
    });
  })
);

module.exports = router;