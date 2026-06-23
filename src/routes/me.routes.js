const express = require("express");
const pool = require("../../db/pool");
const asyncHandler = require("../lib/asyncHandler");
const requireAuth = require("../middlewares/requireAuth");

const router = express.Router();

router.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const r = await pool.query("SELECT id, email, role, created_at FROM users WHERE id = $1", [req.user.id]);
    res.json({ ok: true, user: r.rows[0] || null });
  })
);

module.exports = router;