CREATE TABLE stable_scores_kazan_v2 (
 user_id TEXT NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
 track TEXT NOT NULL CHECK(track='kazan-v2'),
 mode TEXT NOT NULL CHECK(mode IN ('rental','sport')),
 direction TEXT NOT NULL CHECK(direction IN ('reverse','forward')),
 time_ms INTEGER NOT NULL CHECK(time_ms BETWEEN 1 AND 86400000),
 kind TEXT NOT NULL CHECK(kind IN ('solo','race','contact')),
 finished_at INTEGER NOT NULL,
 PRIMARY KEY(user_id,track,mode,direction)
);
CREATE INDEX stable_scores_kazan_v2_rank ON stable_scores_kazan_v2(track,mode,direction,time_ms,finished_at,user_id);
