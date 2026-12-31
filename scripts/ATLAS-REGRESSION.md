# Atlas regression scope

KartAtlas is the independent Kirov-only demo. E-Kart's original full legacy test suite remains in this repository; it intentionally contains fixtures for courses, skins, visual assets, and features not offered by this demo. Do not remove or skip tests merely to manufacture a green suite.

Baseline: published Atlas v22 (f8f2d26a4154e79abab8b1a3bd436f93c01960e4), built with `npm run build`, then `node --test --test-concurrency=4 scripts/*.test.mjs`: 465 passed, 131 failed, 596 total. Examples of scope mismatch: Kazan/Shikana/Paris assets and routes; removed E-Kart F1/DAM/Bani skins; legacy garage indexes larger than the six Atlas entries; E-Kart cache and route expectations. Some otherwise relevant Kirov and UI checks fail in legacy harnesses because they unconditionally load excluded Kazan fixtures, use old fleet indexes, or omit DOM/renderer dependencies. These failures are not blanket evidence of correctness: each active feature still warrants a scope-correct acceptance test.

Atlas-specific targeted online test:
`node --test scripts/atlas-online-integrity.test.mjs`
Uses the checked-in real Kirov geometry through the relay adapter and built Worker plus in-memory SQLite. Verifies stationary/forged lap rejection, legitimate forward and reverse three-lap finishes, reconnect and backwards progress, no ranking/profile writes from online races, and rejects unavailable course/width combinations.

Club funnel acceptance (build first):
`node --test scripts/club-funnel.test.mjs scripts/campaign-analytics.test.mjs`
Covers consent, anonymous aggregate reports, ordering and transient failure recovery without persistence of pending events or any fabricated stages. No test creates production telemetry.
