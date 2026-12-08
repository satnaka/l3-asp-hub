CREATE TABLE IF NOT EXISTS scenario_tans (
  id TEXT PRIMARY KEY,
  session_hash TEXT NOT NULL UNIQUE REFERENCES auth_sessions(token_hash) ON DELETE CASCADE,
  scenario_id TEXT NOT NULL REFERENCES shared_scenarios(id),
  revision INTEGER NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('edit', 'delete')),
  code TEXT,
  expires_at INTEGER NOT NULL,
  verified INTEGER NOT NULL DEFAULT 0,
  editing INTEGER NOT NULL DEFAULT 0
);
