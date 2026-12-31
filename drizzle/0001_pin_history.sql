CREATE TABLE pin_accounts (
 nick_key TEXT PRIMARY KEY NOT NULL,
 user_id TEXT UNIQUE NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
 salt TEXT NOT NULL, verifier TEXT NOT NULL
);
CREATE TABLE pin_sessions (
 digest TEXT PRIMARY KEY NOT NULL,
 user_id TEXT NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
 expires_at INTEGER NOT NULL
);
CREATE INDEX pin_sessions_user ON pin_sessions(user_id,expires_at);
CREATE INDEX pin_sessions_expiry ON pin_sessions(expires_at);
CREATE TABLE pin_limits (
 scope TEXT PRIMARY KEY NOT NULL, until_at INTEGER NOT NULL, hits INTEGER NOT NULL
);
CREATE INDEX pin_limits_expiry ON pin_limits(until_at);
CREATE TABLE driver_runs (
 user_id TEXT NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
 stamp INTEGER NOT NULL, duration_ms INTEGER NOT NULL,
 hp INTEGER NOT NULL, dir INTEGER NOT NULL, kind TEXT NOT NULL,
 finished INTEGER NOT NULL, max_speed REAL NOT NULL, telemetry TEXT NOT NULL,
 PRIMARY KEY(user_id,stamp)
);
