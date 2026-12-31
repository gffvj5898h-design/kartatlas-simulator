CREATE TABLE stable_scores_kazan_v3 (
 user_id TEXT NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
 width TEXT NOT NULL CHECK(width IN ('wide','legacy')),
 kart_id TEXT NOT NULL CHECK(kart_id IN ('kazan-lrx','kazan-rsx-teen','kazan-rsx','kazan-sport','kazan-2drive','sport-boost')),
 physics_revision TEXT NOT NULL CHECK(physics_revision='sodi-v1'),
 direction TEXT NOT NULL CHECK(direction IN ('reverse','forward')),
 time_ms INTEGER NOT NULL CHECK(time_ms BETWEEN 18000 AND 600000),
 kind TEXT NOT NULL CHECK(kind IN ('solo','race','contact')),
 finished_at INTEGER NOT NULL,
 heat INTEGER NOT NULL CHECK(heat IN (22,38,55)),
 grip INTEGER NOT NULL CHECK(grip IN (80,90,100)),
 PRIMARY KEY(user_id,width,kart_id,physics_revision,direction)
);
--> statement-breakpoint
CREATE INDEX stable_scores_kazan_v3_rank ON stable_scores_kazan_v3(width,kart_id,physics_revision,direction,time_ms,finished_at,user_id);
