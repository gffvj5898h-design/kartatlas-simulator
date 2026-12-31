CREATE TABLE profiles (
 user_id TEXT PRIMARY KEY NOT NULL,
 nickname TEXT NOT NULL CHECK(length(nickname) BETWEEN 2 AND 24),
 updated_at INTEGER NOT NULL
);
