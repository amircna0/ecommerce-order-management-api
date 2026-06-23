const pool = require("../../db/pool");

async function getOrderById(id) {
  const orderResult = await pool.query(
    `
    SELECT
      o.id,
      o.user_id,
      u.email AS customer_email,
      o.status,
      o.currency,
      o.total_cents,
      o.inventory_released,
      o.paid_at,
      o.cancelled_at,
      o.refunded_at,
      o.created_at,
      o.updated_at
    FROM orders o
    JOIN users u ON u.id = o.user_id
    WHERE o.id = $1
    `,
    [id]
  );

  const order = orderResult.rows[0];

  if (!order) {
    return null;
  }

  const itemsResult = await pool.query(
    `
    SELECT
      id,
      product_id,
      product_name,
      product_sku,
      unit_price_cents,
      quantity,
      line_total_cents,
      created_at
    FROM order_items
    WHERE order_id = $1
    ORDER BY id ASC
    `,
    [id]
  );

  return {
    ...order,
    items: itemsResult.rows,
  };
}

async function listOrdersForUser(userId, page, limit) {
  const offset = (page - 1) * limit;

  const countResult = await pool.query(
    `
    SELECT COUNT(*)::int AS total
    FROM orders
    WHERE user_id = $1
    `,
    [userId]
  );

  const ordersResult = await pool.query(
    `
    SELECT
      id,
      status,
      currency,
      total_cents,
      created_at,
      updated_at
    FROM orders
    WHERE user_id = $1
    ORDER BY created_at DESC
    LIMIT $2 OFFSET $3
    `,
    [userId, limit, offset]
  );

  return {
    total: countResult.rows[0].total,
    orders: ordersResult.rows,
  };
}

async function listAllOrders(page, limit) {
  const offset = (page - 1) * limit;

  const countResult = await pool.query(`
    SELECT COUNT(*)::int AS total
    FROM orders
  `);

  const ordersResult = await pool.query(
    `
    SELECT
      o.id,
      o.user_id,
      u.email AS customer_email,
      o.status,
      o.currency,
      o.total_cents,
      o.stripe_checkout_session_id,
      o.stripe_payment_intent_id,
      o.stripe_refund_id,
      o.paid_at,
      o.cancelled_at,
      o.refunded_at,
      o.inventory_released,
      o.created_at,
      o.updated_at
    FROM orders o
    JOIN users u ON u.id = o.user_id
    ORDER BY o.created_at DESC
    LIMIT $1 OFFSET $2
    `,
    [limit, offset]
  );

  return {
    total: countResult.rows[0].total,
    orders: ordersResult.rows,
  };
}

module.exports = {
  getOrderById,
  listOrdersForUser,
  listAllOrders,
};