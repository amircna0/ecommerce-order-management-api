const express = require('express');
const dotenv = require('dotenv');
const env = require("./config/env");
const app = express();
const cookieParser = require("cookie-parser");
const helmet = require('helmet');
const cors = require('cors');
dotenv.config({path: './config.env'});
const pool = require("../db/pool");
const port = parseInt(process.env.PORT, 10) || 4000;
const authRoutes = require("./routes/auth.routes");
const meRoutes = require("./routes/me.routes");
const categoryRoutes = require("./routes/categories.routes");
const productRoutes = require("./routes/products.routes");
const orderRoutes = require("./routes/orders.routes");
const adminOrderRoutes = require("./routes/admin.orders.routes");
const checkoutRoutes = require("./routes/checkout.routes");
const stripeWebhookRoutes = require("./routes/stripe.webhook.routes");
const adminInventoryRoutes = require("./routes/admin.inventory.routes");
const notFound = require("./middlewares/notFound");
const errorHandler = require("./middlewares/errorHandler");
const swaggerUi = require("swagger-ui-express");
const swaggerDocument = require("./docs/swagger");

app.use(helmet());
// Keep raw body available for Stripe webhook signature verification
app.use("/webhooks/stripe", stripeWebhookRoutes);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use(cors({ origin: true, credentials: true }));
app.use("/orders", orderRoutes);
app.use("/admin", adminOrderRoutes);  
app.use("/products", productRoutes);
app.use("/checkout", checkoutRoutes);
app.use("/auth", authRoutes);
app.use("/", meRoutes);
app.use("/categories", categoryRoutes);
app.use("/admin/inventory", adminInventoryRoutes);

app.get("/db-health", async (req, res, next) => {
  try {
    const result = await pool.query("SELECT NOW() as now");
    res.json({ ok: true, dbTime: result.rows[0].now });
  } catch (err) {
    next(err);
  }
});

app.get('/health', (req, res) => {
    res.send('Server is running smoothly')
});
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerDocument));

app.get("/tables", async (req, res, next) => {
  try {
    const r = await pool.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema='public'
      ORDER BY table_name;
    `);
    res.json(r.rows.map(x => x.table_name));
  } catch (e) {
    next(e);
  }
});

app.use(notFound);
app.use(errorHandler);

app.listen(port, () => {
  console.log(`Server running on port ${port}`);
});

module.exports = app;