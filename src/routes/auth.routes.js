const express = require("express");
const crypto = require("crypto");
const pool = require("../../db/pool");
const asyncHandler = require("../lib/asyncHandler");
const { hashPassword, verifyPassword } = require("../lib/password");
const { signAccessToken, signRefreshToken, verifyRefreshToken } = require("../lib/authTokens");
const { z } = require("zod");
const validate = require("../middlewares/validate");
const router = express.Router();


//register schema 
const registerSchema = z.object({
  body: z.object({
    email: z.string().email().toLowerCase(),
    password: z.string().min(8).max(100),
  }),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

const loginSchema = z.object({
  body: z.object({
    email: z.string().email().toLowerCase(),
    password: z.string().min(1),
  }),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

function setRefreshCookie(res, token) {
  res.cookie("refreshToken", token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/auth/refresh",
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  });
}

// POST /auth/register
router.post(
  "/register",
  validate(registerSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.validated.body || {};
    if (!email || !password) {
      return res.status(400).json({ ok: false, error: "EmailAndPasswordRequired" });
    }

    const existing = await pool.query("SELECT id FROM users WHERE email = $1", [email.toLowerCase()]);
    if (existing.rowCount) {
      return res.status(409).json({ ok: false, error: "EmailAlreadyInUse" });
    }

    const passwordHash = await hashPassword(password);

    const created = await pool.query(
      "INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id, email, role, created_at",
      [email.toLowerCase(), passwordHash, "CUSTOMER"]
    );

    const user = created.rows[0];

    // Create refresh session
    const sessionId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await pool.query(
      "INSERT INTO refresh_sessions (id, user_id, expires_at) VALUES ($1, $2, $3)",
      [sessionId, user.id, expiresAt]
    );

    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken({ id: sessionId, userId: user.id });

    setRefreshCookie(res, refreshToken);

    res.status(201).json({ ok: true, user, accessToken });
  })
);

// POST /auth/login
router.post(
  "/login",
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.validated.body|| {};
    if (!email || !password) {
      return res.status(400).json({ ok: false, error: "EmailAndPasswordRequired" });
    }

    const result = await pool.query(
      "SELECT id, email, role, password_hash FROM users WHERE email = $1",
      [email.toLowerCase()]
    );
    const userRow = result.rows[0];
    if (!userRow) return res.status(401).json({ ok: false, error: "InvalidCredentials" });

    const ok = await verifyPassword(password, userRow.password_hash);
    if (!ok) return res.status(401).json({ ok: false, error: "InvalidCredentials" });

    const user = { id: userRow.id, email: userRow.email, role: userRow.role };

    const sessionId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await pool.query(
      "INSERT INTO refresh_sessions (id, user_id, expires_at) VALUES ($1, $2, $3)",
      [sessionId, user.id, expiresAt]
    );

    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken({ id: sessionId, userId: user.id });

    setRefreshCookie(res, refreshToken);

    res.json({ ok: true, user, accessToken });
  })
);

// POST /auth/refresh
router.post(
  "/refresh",
  asyncHandler(async (req, res) => {
    const token = req.cookies?.refreshToken;
    if (!token) return res.status(401).json({ ok: false, error: "MissingRefreshToken" });

    let payload;
    try {
      payload = verifyRefreshToken(token); // { sub, jti, iat, exp }
    } catch {
      return res.status(401).json({ ok: false, error: "InvalidRefreshToken" });
    }

    // Check session in DB (revoked/expired)
    const session = await pool.query(
      "SELECT id, user_id, revoked, expires_at FROM refresh_sessions WHERE id = $1",
      [payload.jti]
    );
    const s = session.rows[0];
    if (!s || s.revoked) return res.status(401).json({ ok: false, error: "RefreshSessionInvalid" });
    if (new Date(s.expires_at) < new Date()) return res.status(401).json({ ok: false, error: "RefreshExpired" });

    // Get user
    const userRes = await pool.query("SELECT id, email, role FROM users WHERE id = $1", [s.user_id]);
    const user = userRes.rows[0];
    if (!user) return res.status(401).json({ ok: false, error: "UserNotFound" });

    // Rotate refresh session (optional but good)
    await pool.query("UPDATE refresh_sessions SET revoked = TRUE WHERE id = $1", [s.id]);

    const newSessionId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await pool.query(
      "INSERT INTO refresh_sessions (id, user_id, expires_at) VALUES ($1, $2, $3)",
      [newSessionId, user.id, expiresAt]
    );

    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken({ id: newSessionId, userId: user.id });
    setRefreshCookie(res, refreshToken);

    res.json({ ok: true, accessToken });
  })
);

// POST /auth/logout
router.post(
  "/logout",
  asyncHandler(async (req, res) => {
    const token = req.cookies?.refreshToken;
    if (token) {
      try {
        const payload = verifyRefreshToken(token);
        await pool.query("UPDATE refresh_sessions SET revoked = TRUE WHERE id = $1", [payload.jti]);
      } catch {
        // ignore invalid token
      }
    }

    res.clearCookie("refreshToken", { path: "/auth/refresh" });
    res.json({ ok: true });
  })
);

module.exports = router;