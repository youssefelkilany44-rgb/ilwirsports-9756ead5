# Spec036 R93 — /sessions SSR locale hydration mismatch (15 Nov 2026 MYT)

## Phase A — independent deployed evidence
- Live R92 deployed source `52386f01d` and hosting stable UUID `4f3cbc0c-43ca-4627-98f6-b5afc6083fc6` proved separately.
- Unmodified guest `node scripts/live-smoke.mjs` returned 25/27; only /sessions hydration check and global no-pageerror check failed with React error #418. All routes HTTP 200, and no horizontal overflow in the pass.
- Chrome clean 375px `/sessions` with locale `en-US`: React #418 and "Around New York"; with `en-MY` and `ms-MY`: no #418, default Kuala Lumpur. This is a **separate follow-up** to R92, NOT a new owner screenshot.
- Source root: `RegionProvider` resolved navigator language/localStorage inside `useState` during initial render. SSR has no navigator and rendered the default Malaysia region; client en-US immediately rendered USA. `SessionsPage` also loaded saved filters on the first client render while SSR used defaults.

## Phase B — narrow hydration-safe patch
- RegionProvider's first render uses `DEFAULT_REGION` both on server and client, then `resolveRegion` in its existing post-mount effect. Saved/manual flags, confirmation dismissal, and suggestion dismissal are also restored in effects instead of state initializers. No change to region priority once hydrated.
- Sessions route's initial filters come from `DEFAULT_PERSISTED` plus URL params. On mount it restores stored advanced filters with URL precedence, and only then persists them; prevents overwriting a returning player's saved selections or SSR/client text mismatch.
- No changes to QR payment, backend, policies, migrations, session rows or customer data. No local build per owner law.
- Tests: new `036-r93-region-hydration.test.ts` + existing filter/geo/distance tests.

## Phase C and D acceptance
- Protected TS/guard, regression, normal reviewed PR/merge, exact Lovable import/publish, stable UUID and actual browser checks (clean en-US/en-MY/ms-MY, persisted filters + manual saved region, mobile 320/375/505, no hydration errors), full guest smoke 27/27 required.
- Real paid QR/create/edit/join/receipt and physical device GPS remain separate R92 acceptance OPEN. Hosted Actions still report failures without usable job logs: do not silently claim provider green.
