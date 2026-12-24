-- Ticket 16: Workspace plan tier & optional BYOK API keys for Agency
ALTER TABLE workspaces
  ADD COLUMN IF NOT EXISTS plan_tier TEXT NOT NULL DEFAULT 'starter'
    CHECK (plan_tier IN ('starter', 'growth', 'agency')),
  ADD COLUMN IF NOT EXISTS byok_keys_json JSONB NOT NULL DEFAULT '{}'::jsonb;
