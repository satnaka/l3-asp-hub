-- Authentication is separate from user scenarios and immutable ASP documents.
CREATE TABLE IF NOT EXISTS auth_users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin','editor')),
  password_hash TEXT NOT NULL,
  disabled INTEGER NOT NULL DEFAULT 0 CHECK(disabled IN (0,1)),
  auth_version INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS auth_one_admin ON auth_users(role) WHERE role='admin';
CREATE TRIGGER IF NOT EXISTS auth_max_three BEFORE INSERT ON auth_users
WHEN (SELECT count(*) FROM auth_users) >= 3
BEGIN SELECT RAISE(ABORT, 'account_limit'); END;
CREATE TRIGGER IF NOT EXISTS auth_keep_admin BEFORE DELETE ON auth_users
WHEN OLD.role='admin'
BEGIN SELECT RAISE(ABORT, 'protected_admin'); END;
CREATE TRIGGER IF NOT EXISTS auth_protect_admin BEFORE UPDATE ON auth_users
WHEN OLD.role='admin' AND (NEW.role<>'admin' OR NEW.disabled<>0 OR NEW.username<>OLD.username)
BEGIN SELECT RAISE(ABORT, 'protected_admin'); END;

CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  auth_version INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_sessions_user ON auth_sessions(user_id);
CREATE INDEX IF NOT EXISTS auth_sessions_expiry ON auth_sessions(expires_at);

-- Only keyed hashes are stored for IP/username login throttling.
CREATE TABLE IF NOT EXISTS auth_login_limits (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
