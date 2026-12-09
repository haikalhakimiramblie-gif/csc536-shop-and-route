-- Shop-and-Route Competitive Leaderboard Schema for Cloudflare D1 (SQLite)
-- Run locally:  npx wrangler d1 execute shop-route-leaderboard --local --file=./cloudflare/schema.sql
-- Run remote:   npx wrangler d1 execute shop-route-leaderboard --remote --file=./cloudflare/schema.sql

CREATE TABLE IF NOT EXISTS leaderboard_entries (
  player_id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  anon_tag TEXT NOT NULL,
  show_name INTEGER NOT NULL DEFAULT 1,
  best_score INTEGER NOT NULL DEFAULT 0,
  highest_day INTEGER NOT NULL DEFAULT 1,
  highest_stage INTEGER NOT NULL DEFAULT 0,
  best_accuracy INTEGER NOT NULL DEFAULT 0,
  auth_hash TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  achieved_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_leaderboard_best_score
  ON leaderboard_entries (best_score DESC, highest_day DESC, highest_stage DESC, best_accuracy DESC, achieved_at ASC);

CREATE INDEX IF NOT EXISTS idx_leaderboard_highest_level
  ON leaderboard_entries (highest_day DESC, highest_stage DESC, best_score DESC, best_accuracy DESC, achieved_at ASC);
