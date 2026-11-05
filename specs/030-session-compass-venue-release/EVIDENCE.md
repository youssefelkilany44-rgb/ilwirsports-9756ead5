# Evidence ledger — Spec 030 Phase B

Proof classes: **LOCAL_TESTED** (focused unit/source test) ·
**LIVE_DB_PROVEN** (read-only catalog) · **DEPLOYED** (Phase D on a bound SHA) ·
**BLOCKED**. No local result is described as deployed.

## Release A — P0 hotfix (published)

| Item | Proof | Evidence |
|---|---|---|
| FR-030-001 feed never undefined | LOCAL_TESTED + DEPLOYED | commit `0188d3dfe`; RED 5 failed / 5 passed → GREEN 11/11; 19 focused files 135 passed / 1 skipped; live 375px smoke with the exact crash identity + Kuala Lumpur geo: 0 console errors |
| FR-030-002 YOUR POSITION removed | LOCAL_TESTED + DEPLOYED (source contract) | `030-position-removed` 4/4 + `squad-composition` 16/16; live session detail shows no `YOUR POSITION`; the smoke identity is not joined, so the absence is corroborated by the source contract |
| Guard / push / Publish | DEPLOYED | `PRE-PUSH GUARD: OK`; pushed `96e271861..0188d3dfe` ff; GitHub main = Lovable `latest_commit_sha` = `0188d3dfe`; Publish `d8abc103-e137-4580-b230-08614b08652c` |

## Phase 0 / A / R0

| Item | Proof | Evidence |
|---|---|---|
| Phase 0 | LOCAL_TESTED | `phase-0/OWNER_INPUT.md`, `PRD.md`, `PIP.md`; 7 FRs with source + severity + MoSCoW |
| Phase A | LOCAL_TESTED | `spec.md`, `plan.md`, `research.md`, `data-model.md`, `quickstart.md`, `contracts/journeys.md`, 2 checklists (18/18 + 30/30), `tasks.md`, `analyze.md` 0 CRITICAL/HIGH |
| R0 audit | LOCAL_TESTED | `R0_AUDIT.md`; ledger regenerated (402 → 395 as tasks close); `030-r0-audit.test.ts` 5/5; loose `git log --grep` false positives documented |

## Phase B lanes

| Task | Proof | Evidence |
|---|---|---|
| T030 luxury 3D compass | LOCAL_TESTED | `030-compass-luxury` 5/5: 3D stage, reduced motion, aria-live, 44px CTA, Approximate honesty, one haptic on lock, no direct `navigator.vibrate` |
| T031 24/7 auto bearing + nearest mosque | LOCAL_TESTED | `030-nearest-mosque` 5/5: session-anchored ranking, invalid coords, unavailable ≠ empty, marker layer wired, `navigator.geolocation.getCurrentPosition` + `qiblaBearingDeg`; existing map suites 15/15; negative control 5 fail against the original map |
| T020 one venue/prayer surface | LOCAL_TESTED | `030-venue-unified` 5/5: one mount, one Retry, host XOR player, host/joined windows, deferred map; `029-session-prayer-mount` 5/5; 028 prayer/weather/mosque suites 34/34; negative control fails against the six-mount route |
| T021 R028-57 unavailable vs empty | LOCAL_TESTED (already implemented) | `nearest-mosque.functions.ts` returns `reason: "no_results" \| "unavailable"` with a short failure TTL; assertions in `030-venue-unified` |
| T022 R028-59 cache key | LOCAL_TESTED (already implemented) | `rsvp.functions.ts` fingerprint `[start_at, venue_id, lat, lng, venueName, venueCity]`, caller-visibility recheck, miss TTL 60s; assertions in `030-venue-unified` |
| T040 creation map | LOCAL_TESTED | `030-create-map-pin` 4/4 + 8 venue/wizard suites 52/52: `Use my location` with denial/unsupported copy, deferred Leaflet preview, `canAdvance(0)` + exact validation copy preserved |
| T050 performance | LOCAL_TESTED | `030-session-perf` 5/5; 8 detail queries cached; `DeferredMapMount`; `deriveMapMarkers` wired into `sessions.map.tsx`; previously red `022-se-sessions-filter-perf` now 23/23 |
| T061 self-audit | LOCAL_TESTED | this file; `tsc --noEmit` clean; `git diff --check` clean; no TODO/FIXME introduced; 40/40 030 tests |

## Aggregate

- 030 focused suites: **8 files / 40 tests green**.
- Affected regressions: 029 suite + 028 prayer/map/weather + 022 perf + query/session-core: **225 tests, 3 transient source-contract failures fixed during the audit, 0 remaining**.
- `tsc --noEmit`: clean (8 GB heap).
- No new dependency, no migration, no RLS change, no secret, no local production build.

## Explicitly BLOCKED / not claimed

- `029 T014` — QA inbox + interactive Google/Apple consent.
- Real iOS DeviceOrientation device proof — Phase D BLOCKED.
- Deployed Overpass/mosque provider behaviour — Phase D BLOCKED.
- Live payments / card entry — never performed by agents.
- 14 of the 26 matrix cases remain BLOCKED on owner-gated capabilities.
