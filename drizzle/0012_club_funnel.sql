CREATE TABLE IF NOT EXISTS club_funnel (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  source TEXT NOT NULL CHECK(source IN ('direct','qr','social','club','email','other')),
  started INTEGER NOT NULL DEFAULT 0 CHECK(started IN (0,1)),
  lap INTEGER NOT NULL DEFAULT 0 CHECK(lap IN (0,1)),
  finished INTEGER NOT NULL DEFAULT 0 CHECK(finished IN (0,1)),
  booking INTEGER NOT NULL DEFAULT 0 CHECK(booking IN (0,1))
);
CREATE INDEX IF NOT EXISTS club_funnel_day ON club_funnel(day,source);
