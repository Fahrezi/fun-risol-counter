CREATE INDEX IF NOT EXISTS ix_orders_created_at
  ON orders(created_at);

CREATE INDEX IF NOT EXISTS ix_orders_list_name
  ON orders(list_name);

CREATE INDEX IF NOT EXISTS ix_orders_status_created_at
  ON orders(status, created_at);

CREATE TABLE IF NOT EXISTS app_meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

INSERT OR IGNORE INTO app_meta (key, value) VALUES ('stock_day', '');
