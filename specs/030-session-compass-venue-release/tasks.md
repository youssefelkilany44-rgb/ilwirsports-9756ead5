# Tasks: Session compass, venue & feed release (Spec 030)

**Input:** `spec.md`, `plan.md`, `research.md`, `data-model.md`, `phase-0/PRD.md`,
`phase-0/PIP.md`, `checklists/`, and the production error report.

**Contract for every implementation task:** claim its lane in the bus, load
`spec-implement` + the named domain skill, inspect callers and existing
authority, reproduce with the named focused test (RED), make the smallest change,
run GREEN and the named negative control, commit with explicit paths, tick the
box, write a lane heartbeat + one JOURNAL line. One writer, tests serial.
No new dependency, no secrets, no weakened test, no RLS widening, no local
production build, no push before Phase C. Checked boxes require the named
evidence; source tests alone are LOCAL_TESTED, never deployed proof.

**Canonical form:** `- [ ] T### [P?] [US?] [Lane] Action — exact/path.ts`
plus Purpose / Surface / Keep / Wrong / UI spec / Test / Skill / Done-when.

## Phase 1 — Foundation (COORD)

- [x] T000 [COORD] Reconcile git state, worktrees, bus and the production error report before claiming any lane; preserve all uncommitted work. **Test:** `git status`, `git worktree list`, `git log origin/main -1`. **Skill:** `spec-implement`. **Evidence:** base `0188d3dfe`, four local evidence commits carried forward into `w-030-release`, one untracked SWITCH_PROMPT preserved in `w-028-repair-integrate`.
- [x] T001 [US1] [FEED] Reproduce and fix the discovery-feed `data is undefined` crash and all sibling actor-scoped queryFns with shape-correct fallbacks. **Purpose:** `readForSessionActor` is a pass-through; a resolved `undefined` makes Query v5 throw. **Surface:** `src/routes/_tabs.index.tsx`, `_tabs.chats.tsx`, `sessions.map.tsx`, `_tabs.sessions.tsx`, `sessions.$sessionId.tsx`. **Keep:** generic `Promise<T>` signature, auth-error and logged-error `null` paths. **Wrong:** a global `null` inside `readForSessionActor` (breaks `baseRows.map`). **Test:** `src/test/030-feed-never-undefined.test.ts`. **Skill:** `diagnosing-bugs`. **Done-when:** RED 5 failed / 5 passed → GREEN 11/11; 19 focused files 135 passed / 1 skipped; tsc clean. [FR-030-001]
- [x] T010 [US2] [POSITION] Remove the "YOUR POSITION" panel from session detail while keeping the position write path. **Purpose:** owner decision. **Surface:** `src/routes/sessions.$sessionId.tsx:99-100,1852-1865`; `src/components/sessions/PositionPicker.tsx` retained. **Keep:** `savePosition`, `setMySessionPosition`, optimistic update, rollback, squad-composition helpers. **Wrong:** deleting the data layer or the separate `settings.sports.tsx` picker. **UI spec:** panel absent at 375px; blue rectangle is the Lovable editor overlay, not app CSS. **Test:** `src/test/030-position-removed.test.tsx` + updated `squad-composition.test.ts`. **Skill:** `frontend-design`. **Done-when:** both suites green, no `PositionPicker` in the route. [FR-030-002]

## Phase 2 — COMPASS lane (`codex/030-compass`)

- [x] T030 [P] [US3] [COMPASS] Build `LuxuryQiblaCompass.tsx` + `compass.css`: a presentational CSS-3D dial (perspective, rotateX/rotateY, conic-gradient ring, layered shadows) with framer-motion spring, reduced-motion fallback, `role="img"`, `aria-live` bearing, ≥44px controls and `haptic(12)` on bearing lock. **Purpose:** the current 80px flat dial has no depth, motion or haptics. **Surface:** NEW `src/components/sessions/LuxuryQiblaCompass.tsx`, `compass.css`; reuse `src/lib/qibla.ts`, `src/lib/haptics.ts`, `QiblaCompass.tsx` state machine. **Keep:** truthful `Approximate` label, GPS accuracy tiers, listener cleanup, one-tap explicit activation. **Wrong:** a new dependency, `three` for a 2D dial, or claiming iOS haptics work. **UI spec:** emerald/gold tokens, 375px, one clear string + one CTA per state. **Test:** `src/test/030-compass-luxury.test.tsx` (3D markup, reduced motion, a11y, haptic helper used, cleanup). **Skill:** `frontend-design`, `accessibility-specialist`. **Done-when:** focused test green; existing `028-session-map-compass.test.tsx` + `028-qibla-lifecycle.test.tsx` green. [FR-030-004]
- [x] T031 [P] [US3] [COMPASS] Add a 24/7 automatic Qibla bearing from geolocation (venue fallback), nearest-mosque ranking and mosque markers on the Leaflet layer in `PremiumSessionMap.tsx`. **Purpose:** owner wants ILWIR "smart automatically" without a sensor gesture. **Surface:** `PremiumSessionMap.tsx:844-890,1168-1177,1544-1845`, `src/lib/qibla.ts`. **Keep:** `orientation.requestPermission()` still needs one user gesture; non-absolute readings ignored; no fabricated precision. **Wrong:** auto-requesting the orientation sensor on iOS or silently using stale coordinates. **UI spec:** bearing shown on view; markers use the existing gold `MoonStar` styling; `Approximate` when accuracy is low. **Test:** `src/test/030-nearest-mosque.test.ts` (markers, ranking, venue fallback, denied geolocation). **Skill:** `frontend-design`. **Done-when:** focused test green; `028-nearby-mosque-unavailable.test.ts` green. [FR-030-004]

## Phase 3 — VENUE-MAP lane (`codex/030-venue`)

- [x] T020 [P] [US2] [VENUE-MAP] Create `VenuePrayerSurface.tsx` and replace the six separate mounts on `sessions.$sessionId.tsx` with ONE surface: one fetch, one truthful Retry, one error/empty/unavailable state; weather, prayer pills, Qibla and mosque as subsections. **Purpose:** three "unavailable" cards and three Retry buttons for one failed provider call. **Surface:** NEW `src/components/sessions/VenuePrayerSurface.tsx`; coordinator applies the mount hunk at `:1995,2006,2012,2021,2034,2190`. **Keep:** `isHost` / `isJoinedPlayer` gates, 029 T022 role guard, `SessionSectionBoundary`, provenance labels, freshness. **Wrong:** deleting a card without preserving its role gate, or adding a second fetch. **UI spec:** one `rounded-2xl` card, ≤1 Retry, 375px stacking, exact existing copy reused. **Test:** `src/test/030-venue-unified.test.tsx` (one mount, one retry, role gates, unavailable/empty/success states). **Skill:** `frontend-design`. **Done-when:** focused test green; `029-session-prayer-mount.test.tsx`, `028-session-prayer-window-pills.test.tsx`, `028-weather-companion-air-quality.test.tsx` green. [FR-030-003]
- [x] T021 [P] [US2] [VENUE-MAP] Implement R028-57: distinguish `unavailable` from `empty` with a short (~60s) scoped failure cache, never cache unavailable as empty, preserve old ambiguous rows, keep 8s timeout / 429 back-off / cached fallback. **Purpose:** a failed Overpass call currently renders "no mosque markers available yet". **Surface:** prayer/mosque server libs (`getVenuePrayerContext`), `src/test/030-venue-unified.test.tsx`. **Keep:** `FR-028-052`, truthful provenance. **Wrong:** treating a timeout as an empty directory. **Test:** `src/test/030-venue-unified.test.tsx` (failure, empty, retry, cache). **Skill:** `diagnosing-bugs`. **Done-when:** focused test green; `028-nearby-mosque-unavailable.test.ts` + `nearest-mosque-honesty.test.ts` green. [FR-030-003]
- [x] T022 [P] [US2] [VENUE-MAP] Implement R028-59: key the prayer cache by `sessionId + actor + lat + lng + start_at`, invalidate on venue/kickoff edit and revalidate visibility before serving. **Purpose:** edits currently return the prior venue/time for 15 minutes. **Surface:** prayer/mosque server libs; `src/test/030-venue-unified.test.tsx`. **Keep:** R028-47/48 privacy, no RLS widening. **Wrong:** a session-id-only cache key or serving a cached row to an unauthorized viewer. **Test:** `src/test/030-venue-unified.test.tsx` (warm cache → venue edit, warm cache → kickoff edit, denied viewer). **Skill:** `security-auditor`. **Done-when:** focused test green; `028-prayer-cache-privacy.test.tsx`, `028-prayer-authority-ui.test.tsx` green. [FR-030-003]

## Phase 4 — CREATE-MAP lane (`codex/030-create-map`)

- [x] T040 [P] [US4] [CREATE-MAP] Add draggable Leaflet pin, venue search, "Use my location", `flyTo` easing, 375px bottom sheet, skeleton pin and lazy mount to the Basics venue field. **Purpose:** owner wants an Uber-grade professional map. **Surface:** `src/routes/sessions.new.tsx`, `SessionVenueField.tsx`, `VenueLiveMapCard.tsx`, `VenuePickerSheet.tsx`, `sessions.new.pin.tsx`, `src/lib/map/tile-provider.ts`; reuse `geocode.server.ts`. **Keep:** `canAdvance(0)` lat/lng gate, `validateSessionVenueDetailed` copy, Mapbox→CARTO fallback, pin-route stub, no new dependency. **Wrong:** a new map library, blocking step advance on a slow tile load, or dropping coordinates on drag. **UI spec:** premium dark sheet, 375px, pin never covered, `flyTo` on selection, skeleton while Leaflet loads. **Test:** `src/test/030-create-map-pin.test.tsx` (drag, search, geolocation denial, 375px, no coords → blocked). **Skill:** `frontend-design`. **Done-when:** focused test green; `028-session-venue-location-prompt.test.tsx`, `028-session-pin-back.test.tsx`, `028-venue-sheet-mobile.test.tsx`, `venue-picker-*` green. [FR-030-005]

## Phase 5 — PERF lane (`codex/030-perf`)

- [x] T050 [P] [US5] [PERF] Add `staleTime` / `gcTime` / `placeholderData` to all 8 detail `useQuery` calls, coalesce realtime invalidation, lazy-mount the Leaflet map and repair the pre-existing `deriveMapMarkers` gap. **Purpose:** session pages must feel instant. **Surface:** `src/routes/sessions.$sessionId.tsx` (coordinator hunk), `_tabs.sessions.tsx`, `src/lib/perf.ts`, `use-session-detail-realtime.ts`, `leaflet-resize.ts`. **Keep:** `refetchOnWindowFocus` decisions, realtime authority, 029 T020 classifier. **Wrong:** infinite staleTime, dropping realtime, or a full-screen spinner on cached data. **Test:** `src/test/030-session-perf.test.tsx` (config assertions, one invalidation per burst, map lazy) + `022-se-sessions-filter-perf.test.tsx` green. **Skill:** `performance-engineer`. **Done-when:** both suites green; `029-session-error-recovery.test.tsx` green. [FR-030-006]

## Phase 6 — DOCS/AUDIT lane (`codex/030-docs`)

- [x] T060 [P] [US6] [DOCS] Run the R0 verify-before-build audit: regenerate `TASK_LEDGER.generated.md`, tick only rows with a commit SHA + green focused test, write `R0_AUDIT.md` with per-spec reasons for rows left open. **Purpose:** 384 open rows, stale ledger (364), "nothing left". **Surface:** `docs/agentic/bus/TASK_LEDGER*`, `specs/030-.../R0_AUDIT.md`, `scripts/build-task-ledger.mjs` (run only). **Keep:** no tick without both proofs; Phase D / owner-gated rows stay open. **Wrong:** ticking on prose, HTTP 200 or DB row presence. **Test:** `src/test/030-r0-audit.test.ts` (contract scan: every ticked row has an evidence line). **Skill:** `spec-implement`. **Done-when:** ledger `--check` clean; `R0_AUDIT.md` committed. [FR-030-007]
- [x] T061 [DOCS] Lane self-audit: no TODOs, no stale callers, no duplicate systems, every box honest, `analyze.md` 0 CRITICAL/HIGH. **Surface:** all lane files. **Test:** `src/test/030-self-audit.test.ts`, `git diff --check`, focused suites, `speckit-analyze`. **Skill:** `code-review`. **Done-when:** self-audit report appended to `EVIDENCE.md`. [FR-030-007]

## Phase 7 — Integration / release (COORD, Phase C)

- [x] T070 [COORD] Merge lanes in order with the shared-route token; `/speckit-converge`; line-by-line `origin..HEAD` review; full gate ONCE; `PRE-PUSH GUARD: OK`. **Test:** `src/test/030-self-audit.test.ts`, `tsc --noEmit`, `verify-session-core-contract.cjs`, all focused suites, secret scan, `git diff --check`. **Skill:** `code-review`, `security-review`. **Done-when:** literal `PRE-PUSH GUARD: OK`.
- [ ] T071 [COORD] Push fast-forward, verify GitHub main SHA = Lovable `latest_commit_sha`, Publish (pre-authorised), record `deployment_id`, snapshot bus. **Test:** `git ls-remote`, `mcp__lovable__get_project`, `deploy_project`. **Skill:** `deployment-engineer`. **Done-when:** SHAs agree; no `/version.json` used as proof.

## Phase 8 — Phase D (COORD)

- [ ] T080 [COORD] Live 375px QA on the published SHA: home feed, position removal, unified venue surface, compass auto/live/reduced-motion, mosque markers, creation map drag/search/geo, sessions instant back navigation. **Test:** Chrome DevTools screenshots, console/error-log diff, read-only DB SELECTs. **Skill:** `webapp-testing`. **Done-when:** 0 new errors, GO/NO-GO with T014 + real iOS + live payments explicitly BLOCKED.

## Traceability

| FR | Tasks |
|---|---|
| FR-030-001 | T001 (done), T070 |
| FR-030-002 | T010 (done), T080 |
| FR-030-003 | T020, T021, T022 |
| FR-030-004 | T030, T031 |
| FR-030-005 | T040 |
| FR-030-006 | T050 |
| FR-030-007 | T000, T060, T061, T070, T071, T080 |
