# KARTATLAS simulator

Browser-based kart racing simulator with track geometry, physics, telemetry, replay, local multiplayer relay and multilingual demo interfaces.

This source distribution is based on the maintained KARTATLAS v45 simulator, not the separate commercial website or Telegram bot. This repository is the AGPL-3.0-only source distribution of the simulator.

## Run locally

Node.js 24+ is required.

```sh
cd relay
npm ci
cd ..
npm run dev
```

Open http://127.0.0.1:4173/go. The loopback development server deliberately uses silent QA and does not connect to production rooms. Build the server bundle with `npm run build`. Run the available tests with `node --test --test-concurrency=4 scripts/*.test.mjs`. Verification: local build passed; 558 of 688 tests passed, including one new standalone-origin test, with the same 130 failures as the unmodified v45 baseline (557/687). This is not production certification.

## Contributing and maintenance

- Open a GitHub issue with browser, OS, simulator build, reproduction steps and expected vs actual results.
- For a contribution, create a branch, explain the change and include focused tests. Keep leaderboard and physics changes clearly separated.
- Use synthetic or consented telemetry. Never post credentials or personal contact records.
- Include regression tests and distinguish local checks from deployed-device benchmarks.
- Public deployment access and database configuration are deliberately not included. Campaign identifiers are synthetic fixtures. A deployment may explicitly configure its own HTTPS landing origins with KARTATLAS_ALLOWED_SITE_ORIGINS (comma-separated exact origins); without it, only the app origin is accepted.

Project site: https://kartatlas.pages.dev/

License: GNU Affero General Public License, version 3 only (AGPL-3.0-only). Third-party components retain their own licenses; see scripts/vendor/acorn.LICENSE and asset provenance notes. KARTATLAS marks are not licensed as trademarks.
