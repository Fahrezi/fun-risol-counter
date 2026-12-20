CREATE TABLE IF NOT EXISTS badges (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  icon TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customer_badges (
  customer_name TEXT NOT NULL,
  badge_id TEXT NOT NULL,
  PRIMARY KEY (customer_name, badge_id)
);

CREATE INDEX IF NOT EXISTS ix_customer_badges_badge_id ON customer_badges(badge_id);

ALTER TABLE leaderboard_settings DROP COLUMN category;
