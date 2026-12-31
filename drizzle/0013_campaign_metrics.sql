CREATE TABLE IF NOT EXISTS campaign_hits (
  campaign TEXT NOT NULL, day TEXT NOT NULL, hits INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(campaign, day)
);
CREATE TABLE IF NOT EXISTS campaign_engagement (
  id TEXT PRIMARY KEY, campaign TEXT NOT NULL, day TEXT NOT NULL,
  seconds INTEGER NOT NULL DEFAULT 0 CHECK(seconds BETWEEN 0 AND 7200),
  laps INTEGER NOT NULL DEFAULT 0 CHECK(laps BETWEEN 0 AND 250)
);
CREATE INDEX IF NOT EXISTS campaign_engage_day ON campaign_engagement(campaign,day);
CREATE TABLE IF NOT EXISTS public_traffic (
  day TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('site_open','site_demo_click','app_open')),
  hits INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day,kind)
);
