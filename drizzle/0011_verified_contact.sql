-- Optional verified contact competition. No legacy score tables change.
CREATE TABLE IF NOT EXISTS contact_subjects (
 subject TEXT PRIMARY KEY NOT NULL CHECK(length(subject)=64),
 user_id TEXT UNIQUE NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS contact_races (
 race_id TEXT PRIMARY KEY NOT NULL CHECK(length(race_id)=32),
 report_hash TEXT NOT NULL CHECK(length(report_hash)=64),
 track TEXT NOT NULL CHECK(track IN ('kirov','kazan','kazan-v3','shikana','paris')),
 layout TEXT NOT NULL CHECK(layout IN ('legacy','wide')),
 hp INTEGER NOT NULL CHECK(hp IN (6,9)),
 physics TEXT NOT NULL CHECK(physics IN ('stable','fidelity-v1')),
 direction INTEGER NOT NULL CHECK(direction IN (-1,1)),
 closed_at INTEGER NOT NULL,
 eligible INTEGER NOT NULL CHECK(eligible IN (0,1))
);
CREATE TABLE IF NOT EXISTS contact_results (
 race_id TEXT NOT NULL REFERENCES contact_races(race_id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
 status TEXT NOT NULL CHECK(status IN ('finished','withdrawn','timeout')),
 place INTEGER,
 finish_ms INTEGER,
 points INTEGER NOT NULL CHECK(points BETWEEN 0 AND 10),
 PRIMARY KEY(race_id,user_id),
 CHECK((status='finished' AND place BETWEEN 1 AND 6 AND finish_ms>0) OR (status!='finished' AND place IS NULL AND finish_ms IS NULL AND points=0))
);
CREATE INDEX IF NOT EXISTS contact_races_class ON contact_races(hp,physics,track,direction,eligible);
CREATE INDEX IF NOT EXISTS contact_results_user ON contact_results(user_id);
