# Authoritative online relay (private engineering draft)
Current scope: Kirov, Kazan v2/v3 narrow/wide Shikana and Paris reconstructed routes (beta), two simulator directions, two to six participants, Kirov/Shikana/Paris 6/9 hp (simulated), matching adult Sodi class/power in Kazan. Paris is a game beta, not a measured track or actual 270cc power specification. New protocol `ekart-authority-v1`; completely separate from existing Sites HTTP beta and historical leaderboards. No production rooms or users changed. No public host created.

The server alone integrates the checked-in rigid-body controller at 180 Hz using the actual 1164-point Kirov route (621 wall segments) 2333-point Kazan routes (934 level-specific wall segments), 1783-point Shikana game route (714 level-specific wall segments), and 2556-point Paris game beta (1024 level-specific wall segments). Inputs are gas/brake/reverse/steer plus monotonic sequence. Client positions, laps and speed are rejected. Corrected capsule contact normals, actual class-dependent mass and radius, no collisions on different decks, server-side lap timing. Fixed start with 5-second countdown, 2-second false-start lock, neutral stale/disconnected input, time-ordered input queue during catch-up, 8-minute DNF. WebSocket snapshots at 20 Hz. Resume authenticates a private session token and invalidates the previous transport lease, not the driver slot. Explicit origin allow list; no secrets in URLs, no cookies, no ranking submission. Two room cap by default, bounded payload and rate.

## Local engineering test
```sh
cd relay
npm ci --ignore-scripts --no-audit --no-fund
npm test
EKART_ALLOWED_ORIGINS=http://127.0.0.1:4173 PORT=3001 npm start
```
For a silent loopback-only game + relay preview, `node relay/dev-site.mjs --port 4173` from checkout. The managed preview fixture can run this script as its dev command. The dev server refuses audio files and service worker, disables playback and sets the loopback relay endpoint; it is **not** a public deployment entrypoint.

The official pinned MIT `ws` transport is locked in package-lock.json. Local tests bind loopback only; actual transport/client tests use two WebSocket connections across TCP, rejoin/reload simulation and invalid origin denial. Eight server circuit traversals at controlled speed, Kirov plus three Kazan layouts both directions, no wall strikes after tuning the test driver's lookahead; one 3-lap server Kirov race completed from actual grid to finish (168.294 s with slow controlled test driver, 56.950/55.672/55.672 s, no impacts), explicitly withdrawn second entrant DNF. Actual browser tests on Kirov and Kazan wide: two tabs, join by invitation, green countdown, host/guest actual throttle/HUD, reload during active session retains slot and timer, explicit leave, old offline mode still starts. This is not a two-phone live public test. Measured local six-player simulation ~189 ms for one simulated second before the optimized grid, not a server capacity or phone benchmark.

## Production integration boundary
The game loads the authority client and opt-in UI, but `public/authority-config.js` deliberately configures **null**; public users do not connect to a new endpoint by default. Only configure a vetted deployed WSS endpoint and explicit origin. Preserve previous beta and offline behavior. The same authoritative race uses server pose/temperature/energy/lap timings and renders remote snapshots; client input is not a position. No local physics, old ranking or archived replay in authority mode.

## Still required
- Real hosting with reverse proxy/TLS, operational quotas/rate limits, observability and actual two-device test. Current Sites capabilities document D1/R2 and HTTP but not a persistent WebSocket/DO binding. Do not silently deploy an isolate-local room state or claim external availability. Do not create paid infrastructure without the user's approval.
- Test mobile latency, server process restart behavior. Session reconnect covers transient transport / client reload while the same relay is running, not process loss. Separate new protocol results from old records.
- Preview-only tracks Shikana/Paris remain offline in authoritative mode; do not silently substitute layouts. Race championship and new physics work continue.

### Optional resource simulation (v74, private candidate)
A room created without new configuration fields still runs the original stable
controller. To opt in on create, send configuration
`{physics:"fidelity-v1",initial:{soc:8,remaining:40}}` together with the existing
track/layout/power/class/direction fields. Allowed initial SOC percentages:
100/50/20/8; initial remaining tyre percentages: 100/70/40. The host chooses the
same stock model, limiter, starting conditions and resource scenario for everyone.
Inputs are still only sequenced pedal/steering commands; the relay owns every
pack, axle and resource value. Joining/reconnecting cannot change that scenario.
The optional `state.fidelity` contains `values` (front/rear remaining %, SOC %,
terminal voltage V, current A, pack temperature °C) and `grips`
(front/rear effective factors). The web client displays server snapshots, not
a second local energy simulation. No rank or old HTTP-beta change. This has
only been verified on loopback, not a publicly deployed relay.

## Optional verified profile competition (disabled by default)

This requires an independently hosted TLS relay, a Worker with migration 0011 applied, and a private persistent volume. Do not configure production or expose a path before the operator has authorized the deployment. Guest rooms remain independent.

- Worker: separate EKART_CONTACT_TICKET_KEY and EKART_CONTACT_INGEST_KEY (each a 256-bit lowercase hex secret, distinct); EKART_CONTACT_RESULT_PUBLIC_KEY (base64url unpadded Ed25519 SPKI). These must be configured as server-only secrets/config; no key is in this repo.
- Relay: matching two secrets, EKART_RESULT_PRIVATE_KEY (Ed25519 private PEM), EKART_CONTACT_INGEST_URL (exact HTTPS /api/contact-ingest, no redirects), EKART_CONTACT_OUTBOX_DIR (absolute private 0700 directory on persistent local volume; files 0600). Existing explicit EKART_ALLOWED_ORIGINS still required. If any configuration is incomplete, refuse verified mode. The normal no-config relay is guest-only.
- contact-ticket: authenticated current PIN session, 45s one-use scoped ticket; nonce cache local to the single relay process. No private subjects in client room result or copy. No public login credential exchange.
- Worker intake verifies exact pinned Ed25519 signed full result+bindings via server-only authenticated connection, stores all verified participants atomically and idempotently; points10/6/4/3/2/1, only with at least two finishers, separate 6/9 hp and stable/fidelity. This is competition points, not Elo or a guarantee against collusion.
- Report outbox exclusively writes signed reports to per-race 0600 files via non-overwriting atomic link and fsync. Pending files retry after process restart and room expiry; delete only on trusted saved:true acknowledgment (which may be duplicate). Admission withheld near bounded storage cap. Invalid/symlink files retained for operator review, never followed. No keys are stored in the queue. Single relay process per directory; do not share across uncoordinated relay instances. A crash before a completed durable write cannot be guaranteed to preserve an unfinished report; a persistent filesystem and backup are needed. Rotation of subject ticket key requires explicit data migration; no automatic mapping changes.
- Local tests exercise actual Worker in-memory D1, real WebSocket admission, actual two-driver simulated finish and points, loss of ack/restart, scoped tickets and no secret in public packets. No public deployment, real device or host proof.
