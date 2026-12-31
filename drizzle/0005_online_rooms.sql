CREATE TABLE IF NOT EXISTS ekart_online_rooms (
 code TEXT PRIMARY KEY NOT NULL,
 host TEXT NOT NULL,
 track TEXT NOT NULL CHECK(track IN ('kirov','kazan','kazan-v3')),
 hp INTEGER NOT NULL CHECK(hp IN (6,9)),
 dir INTEGER NOT NULL CHECK(dir IN (-1,1)),
 starts_at INTEGER,
 join_reservations INTEGER NOT NULL DEFAULT 1 CHECK(join_reservations BETWEEN 1 AND 12),
 expires_at INTEGER NOT NULL,
 created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS ekart_online_members (
 room TEXT NOT NULL REFERENCES ekart_online_rooms(code) ON DELETE CASCADE,
 id TEXT NOT NULL,
 token_hash TEXT NOT NULL UNIQUE,
 nick TEXT NOT NULL,
 slot INTEGER NOT NULL CHECK(slot BETWEEN 0 AND 5),
 last_seen INTEGER NOT NULL,
 state_json TEXT,
 state_at INTEGER,
 finish_at INTEGER,
 PRIMARY KEY(room,id),
 UNIQUE(room,slot)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS ekart_online_rooms_expires ON ekart_online_rooms(expires_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS ekart_online_daily (
 day_utc INTEGER PRIMARY KEY NOT NULL,
 created INTEGER NOT NULL CHECK(created BETWEEN 1 AND 6)
);
