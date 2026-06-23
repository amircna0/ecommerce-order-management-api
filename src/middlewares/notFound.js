function notFound(req, res, next) {
  res.status(404).json({
    ok: false,
    error: "route not found brov :((",
    message: `Cannot ${req.method} ${req.originalUrl}`,
  });
}

module.exports = notFound;