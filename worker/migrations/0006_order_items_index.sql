CREATE INDEX IF NOT EXISTS ix_order_items_order_id
  ON order_items(order_id);
