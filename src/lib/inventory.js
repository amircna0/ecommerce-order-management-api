async function releaseInventoryForOrder(client, orderId, userId, reason) {
  const orderResult = await client.query(
    `
    SELECT id, inventory_released
    FROM orders
    WHERE id = $1
    FOR UPDATE
    `,
    [orderId]
  );

  const order = orderResult.rows[0];

  if (!order) {
    throw new Error("OrderNotFound");
  }

  if (order.inventory_released) {
    return {
      released: false,
      reason: "InventoryAlreadyReleased",
    };
  }

  const itemsResult = await client.query(
    `
    SELECT
      product_id,
      quantity
    FROM order_items
    WHERE order_id = $1
      AND product_id IS NOT NULL
    `,
    [orderId]
  );

  for (const item of itemsResult.rows) {
    await client.query(
      `
      UPDATE products
      SET stock_quantity = stock_quantity + $1,
          updated_at = NOW()
      WHERE id = $2
      `,
      [item.quantity, item.product_id]
    );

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
      VALUES ($1, $2, 'ORDER_RELEASED', $3, $4, $5)
      `,
      [
        item.product_id,
        orderId,
        item.quantity,
        reason || `Stock released for order #${orderId}`,
        userId,
      ]
    );
  }

  await client.query(
    `
    UPDATE orders
    SET inventory_released = TRUE,
        updated_at = NOW()
    WHERE id = $1
    `,
    [orderId]
  );

  return {
    released: true,
  };
}

module.exports = {
  releaseInventoryForOrder,
};