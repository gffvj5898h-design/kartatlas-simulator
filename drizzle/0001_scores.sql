CREATE TABLE scores (
 user_id TEXT NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
 mode TEXT NOT NULL CHECK(mode IN ('rental','sport')),
 direction TEXT NOT NULL CHECK(direction IN ('reverse','forward')),
 time_ms INTEGER NOT NULL CHECK(time_ms BETWEEN 13000 AND 600000),
 finished_at INTEGER NOT NULL,
 PRIMARY KEY (user_id, mode, direction)
);
