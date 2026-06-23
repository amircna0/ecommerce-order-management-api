const rateLimit = require("express-rate-limit");

const generalRateLimiter = rateLimit({
  windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_MAX) || 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    ok: false,
    error: "TooManyRequests",
    message: "Too many requests. Please try again later.",
  },
});

const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.AUTH_RATE_LIMIT_MAX) || 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    ok: false,
    error: "TooManyAuthRequests",
    message: "Too many authentication attempts. Please try again later.",
  },
});

module.exports = {
  generalRateLimiter,
  authRateLimiter,
};