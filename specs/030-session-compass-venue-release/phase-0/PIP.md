# PIP — Spec 030 Project Implementation Plan

**Input:** `PRD.md`, `OWNER_INPUT.md`, repo + live DB read-only audit.
**Base:** `origin/main 0188d3dfe` (Release A hotfix, published).
**Workflow:** `PROMPT_TEMPLATE_PHASE_ABCD_SPECKIT_1.1.md` v3, Phase 0→A→B→C→D.

## 1. Milestones (dependency order)

| # | Milestone | Deliverable | Definition of done |
|---|---|---|---|
| M0 | Release A hotfix | `0188d3dfe` pushed + published | PRE-PUSH GUARD: OK; GitHub + editor SHA agree; live 375px smoke clean |
| M1 | Phase 0 discovery | `OWNER_INPUT.md`, `PRD.md`, `PIP.md` | 7 FRs with sources, MoSCoW, evidence tags, Phase D checklist |
| M2 | Phase A plan | `spec.md`, `plan.md`, `tasks.md`, `checklists/`, `analyze.md`, bus | 0 CRITICAL/HIGH, every FR → ≥1 task, disjoint lane table |
| M3 | R0 audit | `R0_AUDIT.md`, regenerated ledger | every ticked row has SHA + green focused test |
| M4 | Phase B lanes | 7 lane branches, one focused test per task | all lane suites green, each task committed + ticked + checkpointed |
| M5 | Phase C converge | merged release branch, full gate once | `PRE-PUSH GUARD: OK`, pushed, Publish, SHA bound |
| M6 | Phase D QA | live 375px matrix + GO/NO-GO | error-log diff = 0 new errors, blockers explicit |

M0 is **DONE**. M1 is this document set. M2–M6 follow.

## 2. Milestone → files / data / tests

| Milestone | Files / areas | Data / migrations | Test strategy |
|---|---|---|---|
| M0 (done) | `src/routes/_tabs.index.tsx`, `_tabs.chats.tsx`, `sessions.map.tsx`, `_tabs.sessions.tsx`, `sessions.$sessionId.tsx`, `src/test/030-*`, `squad-composition.test.ts` | none | RED 5/5 → GREEN 11/11; 19 focused files 135 passed/1 skipped; `tsc --noEmit`; session-core 39 assertions; guard |
| M1 | `specs/030-.../phase-0/*` | none | document review |
| M2 | `specs/030-.../*`, `.specify/feature.json`, `docs/agentic/bus/*` | none | `speckit-analyze` clean |
| M3 | `docs/agentic/bus/TASK_LEDGER.generated.md`, `specs/030-.../R0_AUDIT.md` | none | `node scripts/build-task-ledger.mjs --check` |
| M4 FEED | `src/lib/session-query-actor.ts`, `query-client.ts`, `discovery.functions.ts`, `_tabs.index.tsx`, `_tabs.chats.tsx`, `sessions.map.tsx` | none | `030-feed-*` |
| M4 POSITION | `src/test/030-position-removed.test.tsx` (source fix already in M0) | none | existing squad/position suites |
| M4 COMPASS | `PremiumSessionMap.tsx`, `QiblaCompass.tsx`, `QiblaFullScreen.tsx`, `src/lib/qibla.ts`, NEW `LuxuryQiblaCompass.tsx` + `compass.css` | none | `030-compass-*`, `030-nearest-mosque.test.ts`, `028-session-map-compass.test.tsx`, `028-qibla-lifecycle.test.tsx` |
| M4 VENUE-MAP | NEW `VenuePrayerSurface.tsx`, prayer/mosque server libs | none (in-memory/scoped caches) | `030-venue-unified.test.tsx`, `030-r028-57-*`, `030-r028-59-*`, `028-nearby-mosque-unavailable.test.ts`, `028-prayer-cache-privacy.test.tsx` |
| M4 CREATE-MAP | `sessions.new.tsx`, `SessionVenueField.tsx`, `VenueLiveMapCard.tsx`, `VenuePickerSheet.tsx`, `sessions.new.pin.tsx`, `tile-provider.ts` | none | `030-create-map-*`, `028-session-venue-location-prompt.test.tsx`, `028-session-pin-back.test.tsx`, `venue-picker-*` |
| M4 PERF | `_tabs.sessions.tsx`, `src/lib/perf.ts`, `use-session-detail-realtime.ts`, `leaflet-resize.ts` | none | `030-session-perf.test.tsx`, `022-se-sessions-filter-perf.test.tsx` (fix pre-existing `deriveMapMarkers` gap) |
| M4 DOCS | `specs/030-.../**`, bus | none | self-audit task |
| M5 | release branch, guard script | **no migration planned** | full gate ONCE, `PRE-PUSH GUARD: OK` |
| M6 | live URL | read-only DB SELECTs only | 375px Chrome DevTools, console/error-log diff |

## 3. Lane preview (disjoint file sets)

| Lane | Owned files | Effort |
|---|---|---|
| FEED | `session-query-actor.ts`, `query-client.ts`, `discovery.functions.ts`, `_tabs.index.tsx`, `_tabs.chats.tsx`, `sessions.map.tsx`, `src/test/030-feed-*` | S |
| POSITION | `src/test/030-position-removed.test.tsx` | S |
| COMPASS | `PremiumSessionMap.tsx`, `QiblaCompass.tsx`, `QiblaFullScreen.tsx`, `qibla.ts`, `LuxuryQiblaCompass.tsx`, `compass.css`, `src/test/030-compass-*` | L |
| VENUE-MAP | `VenuePrayerSurface.tsx`, prayer/mosque server libs, `src/test/030-venue-*` | L |
| CREATE-MAP | `sessions.new.tsx`, `SessionVenueField.tsx`, `VenueLiveMapCard.tsx`, `VenuePickerSheet.tsx`, `sessions.new.pin.tsx`, `tile-provider.ts`, `src/test/030-create-map-*` | L |
| PERF | `_tabs.sessions.tsx`, `perf.ts`, `use-session-detail-realtime.ts`, `leaflet-resize.ts`, `src/test/030-perf-*` | M |
| DOCS/AUDIT | `specs/030-*/**`, `docs/agentic/bus/**`, `.specify/feature.json` | M |

**Shared-file hand-over:** `sessions.new.tsx` is owned solely by CREATE-MAP.
`sessions.$sessionId.tsx` uses a coordinator-held single-writer token in order
**POSITION → VENUE-MAP → COMPASS → PERF → FEED**; each lane submits an exact
`file:line` hunk through `docs/agentic/bus/REQUESTS.md`, the coordinator re-reads
HEAD, applies, commits once and flips the token. No concurrent edits. One writer,
all tests serial.

## 4. Migration list

**None.** All changes are client components, existing server functions and
scoped/in-memory caches. If a migration becomes unavoidable: forward-only with a
pre-assigned timestamp, owner approval, `lock_timeout ≤ 8s`, preflight
`idle in transaction = 0`, dry-run ending in forced rollback, then independent
`pg_proc` / `pg_trigger` / ACL readback. Never TRUNCATE cron refresh tables.
Never edit an applied migration.

## 5. Risk → mitigation → rollback

| Risk | Mitigation | Rollback |
|---|---|---|
| Query fallback shape wrong | shape-specific fallbacks + focused tests | revert the single commit; `git revert` on the release branch |
| Compass consolidation drops a role-gated card | `isHost` gate preserved; existing 028 card suites kept green | revert `VenuePrayerSurface` mount, keep old mounts until fixed |
| New 3D CSS hurts reduced-motion / a11y | `prefers-reduced-motion`, `role="img"`, `aria-live`, 44px targets, focused test | disable animation via CSS only |
| Map drag breaks `canAdvance(0)` | keep validation + lat/lng contract; focused test | revert pin handler |
| Perf change causes stale data | conservative staleTime (15–60s) + `placeholderData`, realtime invalidation retained | revert query options |
| Guard / tsc OOM | `NODE_OPTIONS=--max-old-space-size=8192`; never bypass | report and stop |
| `origin/main` moves | stop and re-base, never force | ff-only |
| Deploy SHA unverifiable | GitHub SHA + `latest_commit_sha` + `deployment_id` | no claim of deployed proof |

## 6. Phase D acceptance checklist (draft)

- [ ] Home `/` for the exact crash uid with Kuala Lumpur geo: no
      `data is undefined`, no new console errors.
- [ ] Session detail: no "YOUR POSITION" panel; lineup/capacity still work.
- [ ] One venue/prayer surface: one Retry per failure; unavailable ≠ empty;
      provenance labels truthful.
- [ ] Compass: bearing on view without sensor; one-tap live dial; reduced
      motion; `Approximate` only when uncalibrated; haptic/no-op fallback.
- [ ] Mosque markers on the map; nearest computed from session coords.
- [ ] Create session at 375px: drag pin, search, geolocation, tile fallback,
      `canAdvance(0)` still gated on lat/lng.
- [ ] Sessions list/detail back navigation instant; no spinner on cached data.
- [ ] Error-log diff vs baseline = 0 new errors.
- [ ] `T014`, real iOS DeviceOrientation, live payments, deployed Overpass
      provider proof recorded BLOCKED with reasons, never passed.

## 7. Release A evidence (completed)

`0188d3dfe` — `PRE-PUSH GUARD: OK` (preview guard intact, frozen lockfile,
`tsc --noEmit`, diff review clean), pushed `96e271861..0188d3dfe` fast-forward,
GitHub main = Lovable `latest_commit_sha` = `0188d3dfe`, Publish
`deployment_id d8abc103-e137-4580-b230-08614b08652c`. Live smoke at 375×812×3
with the exact QA identity and Kuala Lumpur geolocation: home rendered with nav,
no error banner, **0 console errors**; session detail rendered with 0 section
errors and no `YOUR POSITION` text. Caveat: the smoke identity is not joined to
that session, so the absence of the panel is corroborated by the source contract
test rather than by that screenshot alone. `build: "unknown"` on `/version.json`
is by design and is not SHA proof.

**Pre-existing baseline defect carried into Phase B PERF:** `022-se-sessions-filter-perf.test.tsx`
expects `deriveMapMarkers` in `_tabs.sessions.tsx`; it fails identically on the
pristine published tree (1 failed / 22 passed). Not caused by Release A.

PRD+PIP READY — APPROVE TO START PHASE A.
