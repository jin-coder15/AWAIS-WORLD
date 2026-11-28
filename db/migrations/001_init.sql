-- AWAIS WORLD PostgreSQL Schema Migration 001
-- Stores persistent platform settings and hashed Owner/Admin credentials.

CREATE TABLE IF NOT EXISTS platform_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  global_player_limit INTEGER NOT NULL DEFAULT 12 CHECK (global_player_limit >= 2 AND global_player_limit <= 100),
  maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
  allow_private_rooms BOOLEAN NOT NULL DEFAULT TRUE,
  announcement_banner TEXT NOT NULL DEFAULT '',
  admin_can_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  game_availability JSONB NOT NULL DEFAULT '{"chess": true, "tic-tac-toe": true, "snake-arena": true, "awais-world": true}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO platform_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS staff_accounts (
  role TEXT PRIMARY KEY CHECK (role IN ('owner', 'admin')),
  username TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS staff_accounts_username_lower_idx
  ON staff_accounts (LOWER(username));
