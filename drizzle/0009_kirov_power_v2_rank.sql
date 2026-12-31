CREATE TABLE stable_scores_kirov_v2 (
 user_id TEXT NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
 mode TEXT NOT NULL CHECK(mode IN ('rental','sport')),
 direction TEXT NOT NULL CHECK(direction IN ('reverse','forward')),
 time_ms INTEGER NOT NULL CHECK(time_ms BETWEEN 13000 AND 600000),
 kind TEXT NOT NULL CHECK(kind IN ('solo','race','contact')),
 finished_at INTEGER NOT NULL,
 heat INTEGER NOT NULL CHECK(heat IN (22,38,55)),
 grip INTEGER NOT NULL CHECK(grip IN (80,90,100)),
 PRIMARY KEY(user_id,mode,direction)
);
CREATE INDEX stable_scores_kirov_v2_rank ON stable_scores_kirov_v2(mode,direction,time_ms,finished_at,user_id);
