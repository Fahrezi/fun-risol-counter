CREATE TABLE IF NOT EXISTS leaderboard_settings (
  name TEXT PRIMARY KEY,
  hidden INTEGER NOT NULL DEFAULT 0,
  category TEXT
);
