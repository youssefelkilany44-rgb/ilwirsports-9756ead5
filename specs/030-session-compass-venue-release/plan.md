# Implementation Plan — Spec 030

**Tech stack:** TanStack Start + React 19 + TypeScript, TanStack Query v5,
Supabase (read-only from the client), Leaflet 1.9 + Mapbox dark-v11 tiles with
CARTO fallback, framer-motion 12, `@capacitor/haptics` via `src/lib/haptics.ts`,
Vitest 3 + happy-dom (unit-only workspace `vitest.unit.tmp.config.ts`).

**Base:** `origin/main 0188d3dfe` (Release A hotfix). **No new dependency.**

## 1. Architecture — reuse first

| Concern | Existing unit to reuse | New / changed |
|---|---|---|
| Actor-scoped reads | `src/lib/session-query-actor.ts` `readForSessionActor`, `actorChangedQueryResult` | shape-correct `?? fallback` per queryFn (done in Release A) |
| Qibla math | `src/lib/qibla.ts`, `QiblaCompass.tsx` state machine | `LuxuryQiblaCompass.tsx` + `compass.css` (presentational only) |
| Session map | `PremiumSessionMap.tsx` (Leaflet layer `:1168-1177`, qibla `:1544-1845`, mosque `:1572-1587`) | mosque markers + nearest ranking; compass subcomponent |
| Prayer / weather | `WeatherCompanion.tsx`, `PlayerPrayerCard.tsx`, `SessionPrayerWindowPills.tsx`, `PrayerContextPanel.tsx`, `PrayerAwareCallout` | one wrapper `VenuePrayerSurface.tsx` with one fetch + one Retry |
| Prayer/mosque caching | `getVenuePrayerContext` server helper | status contract + key by session+actor+coords+kickoff |
| Creation venue | `SessionVenueField.tsx`, `VenueLiveMapCard.tsx`, `VenuePickerSheet.tsx`, `tile-provider.ts`, `geocode.server.ts` | draggable marker, geolocation, `flyTo`, lazy mount, 375px sheet |
| Perf | `src/lib/perf.ts`, `query-client.ts`, `leaflet-resize.ts`, `use-session-detail-realtime.ts` | query options, coalesced invalidation, `React.lazy` map |
| Error isolation | `ReportingErrorBoundary`, `SessionSectionBoundary`, `classifySessionDetail`, `SessionDetailRecovery` | unchanged; consolidation must not bypass them |
| Gates | `scripts/pre-push-main-guard.cjs`, `scripts/verify-session-core-contract.cjs`, `scripts/build-task-ledger.mjs` | unchanged |

## 2. Data / contract changes

- No schema, no migration, no RLS policy, no grant change. **`supabase/migrations/`
  is untouched.**
- Client-side query result contracts per `data-model.md` (Release A done).
- Prayer/mosque lookup result gains an explicit `status` discriminator; caches
  keyed by `sessionId + actor + lat + lng + start_at`.
- `readForSessionActor<T>` generic signature unchanged.

## 3. Migrations

**None.** If one becomes unavoidable the coordinator stops for named owner
approval (pre-authorisation covers push/Publish only), then: forward-only,
pre-assigned timestamp, `lock_timeout ≤ 8s`, preflight `idle in transaction = 0`,
dry-run with forced rollback, apply with the tracking row in the same
transaction, independent `pg_proc` / `pg_trigger` / ACL readback. Never edit an
applied migration. Never TRUNCATE cron refresh tables.

## 4. Lane table — disjoint ownership

| Lane | Branch prefix | Exclusive owned files | Hand-over |
|---|---|---|---|
| FEED | `codex/030-feed` | `src/lib/session-query-actor.ts`, `query-client.ts`, `discovery.functions.ts`, `src/routes/_tabs.index.tsx`, `_tabs.chats.tsx`, `sessions.map.tsx`, `src/test/030-feed-*` | submits hunks for shared routes via `REQUESTS.md` |
| POSITION | `codex/030-position` | `src/test/030-position-removed.test.tsx` | source fix already in Release A |
| COMPASS | `codex/030-compass` | `PremiumSessionMap.tsx`, `QiblaCompass.tsx`, `QiblaFullScreen.tsx`, `src/lib/qibla.ts`, NEW `LuxuryQiblaCompass.tsx` + `compass.css`, `src/test/030-compass-*`, `030-nearest-mosque.test.ts` | `sessions.$sessionId.tsx` token step 3 |
| VENUE-MAP | `codex/030-venue` | NEW `VenuePrayerSurface.tsx`, prayer/mosque server libs, `src/test/030-venue-unified.test.tsx` (R028-57/59 verified in server helpers) | `sessions.$sessionId.tsx` token step 2 |
| CREATE-MAP | `codex/030-create-map` | `src/routes/sessions.new.tsx`, `SessionVenueField.tsx`, `VenueLiveMapCard.tsx`, `VenuePickerSheet.tsx`, `sessions.new.pin.tsx`, `src/lib/map/tile-provider.ts`, `src/test/030-create-map-*` | sole writer of `sessions.new.tsx` |
| PERF | `codex/030-perf` | `src/routes/_tabs.sessions.tsx`, `src/lib/perf.ts`, `use-session-detail-realtime.ts`, `leaflet-resize.ts`, `src/test/030-perf-*` | `sessions.$sessionId.tsx` token step 4 |
| DOCS/AUDIT | `codex/030-docs` | `specs/030-*/**`, `docs/agentic/bus/**`, `.specify/feature.json` | bus writer |

**Single-writer token for `sessions.$sessionId.tsx`:**
POSITION → VENUE-MAP → COMPASS → PERF → FEED. Each lane submits an exact
`file:line` hunk in `REQUESTS.md`; the coordinator re-reads HEAD, applies,
commits once, flips the token. No concurrent writers. Tests run serially.

## 5. Task phases

1. **Foundation** — Phase 0/A docs, feature pointer, bus init, R0 audit.
2. **Tests (RED)** — each lane writes its named focused test first and runs it.
3. **Core** — COMPASS, VENUE-MAP, CREATE-MAP, PERF implementations.
4. **Integration** — coordinator merges, full gate once, guarded push.
5. **Polish / verify** — Phase D live QA, GO/NO-GO, evidence ledger.

## 6. Risks

| Risk | Mitigation |
|---|---|
| Shape-wrong fallback | data-model contracts + focused tests (done) |
| Consolidation drops role gates | `isHost` / `isJoinedPlayer` checks preserved; 029 T022 test kept green |
| iOS sensor cannot be automatic | auto bearing is coordinate-only; live dial keeps one tap |
| 3D CSS breaks reduced motion / a11y | media query, `aria-live`, 44px targets, focused test |
| Map drag desyncs fee/capacity | `canAdvance(0)` + `validateSessionVenueDetailed` unchanged |
| Stale session data | conservative staleTime + realtime invalidation retained |
| Guard/tsc OOM | 8 GB heap, never bypass |
| `origin/main` moves | stop and re-base, ff-only |
| False deployed proof | GitHub SHA + editor SHA + deployment_id; no `/version.json` |

## 7. Test strategy

- Phase B: ONE focused test per task, RED→GREEN, negative control where named.
  Runner: `NODE_OPTIONS=--max-old-space-size=6144 node ./node_modules/vitest/vitest.mjs run --workspace vitest.unit.tmp.config.ts <file>`.
- Phase C: `tsc --noEmit` (8 GB), `verify-session-core-contract.cjs`
  (39 assertions), full gate once, `PRE-PUSH GUARD: OK`.
- Phase D: 375px Chrome DevTools, console/error-log diff, read-only DB SELECTs.
- BANNED in Phase B: production builds, full suites, E2E, dev servers, prod
  writes, installs, pushes, bot messages.

## 8. Definition of done

All FRs mapped to ≥1 task, all lane focused tests green, `analyze.md` 0
CRITICAL/HIGH, `R0_AUDIT.md` honest, guard OK, pushed ff, Publish with SHA
agreement, Phase D error-log diff 0 new errors, blockers recorded as BLOCKED
(never passed).
