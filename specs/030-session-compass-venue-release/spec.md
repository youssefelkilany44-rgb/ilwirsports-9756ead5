# Feature Specification: Session compass, venue & feed release

**Feature Branch**: `codex/030-session-compass-venue`

**Created**: 2026-11-05

**Status**: Phase A

**Input**: `phase-0/OWNER_INPUT.md`, `phase-0/PRD.md`, `phase-0/PIP.md`, the
production error report of 2026-11-05T11:26:42Z, four owner screenshots, and the
open rows in specs 028 / 029.

## User Scenarios & Testing

### User Story 1 — Home feed never crashes (P0)

A signed-in player opens `/`. A server function may resolve `undefined` through
a serialization/Response edge, but the feed must degrade honestly instead of
throwing `"data is undefined"` into the error boundary.

**Independent test**: `src/test/030-feed-never-undefined.test.ts` (RED→GREEN done
in Release A) plus a live 375px visit with the exact crash identity and Kuala
Lumpur geolocation; console error diff = 0.

1. **Given** an actor-scoped queryFn whose read resolves `undefined`, **when** the
   query settles, **then** it resolves a defined, shape-correct value and never
   triggers TanStack Query v5's `data is undefined` error.
2. **Given** an auth error or a logged provider error, **when** the catch runs,
   **then** the existing `null` paths remain unchanged.
3. **Given** any other actor-scoped query (chats, nearby, map, grouped, detail),
   **when** its read resolves `undefined`, **then** it keeps its own data shape
   instead of crashing a different screen.

### User Story 2 — One honest venue, prayer and Qibla surface (P1)

A host, player or permitted guest opens a session and sees ONE coherent card for
weather, prayer windows, Qibla, nearest mosque and the map — not six cards with
three Retry buttons.

**Independent test**: `src/test/030-venue-unified.test.tsx` (which also asserts the R028-57
unavailable-vs-empty and R028-59 cache-key contracts already implemented in the
server helpers), plus the existing 028 prayer/mosque/privacy suites.

1. **Given** the mosque directory is unavailable, **when** the card renders,
   **then** it says unavailable with one Retry and never claims "no mosques
   found"; a short failure cache must not be reused as an empty result.
2. **Given** a genuine empty result, **when** the card renders, **then** it says
   empty truthfully and preserves older ambiguous cached rows without asserting
   they prove no results.
3. **Given** the venue or kickoff changes, **when** prayer data is requested,
   **then** the cache is keyed by session, actor, coordinates and kickoff so the
   previous venue/time cannot be served for 15 minutes.
4. **Given** an unauthorized viewer, **when** a session-only cache is consulted,
   **then** visibility is revalidated before anything is served (R028-47/48).
5. **Given** a host, **when** the surface renders, **then** host-only content is
   gated by `isHost` and provenance labels ("Official timetable" vs
   "Approximate zone") plus freshness are preserved.

### User Story 3 — A smart, accurate, luxurious compass (P1)

The Qibla direction is computed automatically from the user's location 24/7,
with an optional live 3D dial, haptics, clear guidance and mosque markers on the
map.

**Independent test**: `src/test/030-compass-luxury.test.tsx`,
`030-nearest-mosque.test.ts`, `028-session-map-compass.test.tsx`,
`028-qibla-lifecycle.test.tsx`, plus Phase D 375px reduced-motion and a11y checks.

1. **Given** a permitted viewer opens a session, **when** the page settles,
   **then** a Qibla bearing is computed from the user's location (falling back to
   the session venue) with no sensor gesture required.
2. **Given** the user wants the rotating live dial, **when** they tap once,
   **then** the device-orientation permission is requested, listeners are cleaned
   up on unmount, and non-absolute readings are ignored. On iOS this one tap is
   mandatory; the spec must not pretend otherwise.
3. **Given** an uncalibrated or low-accuracy reading, **when** the bearing shows,
   **then** it is labelled `Approximate`; true vs magnetic north and GPS accuracy
   tiers are distinguished; precision is never fabricated.
4. **Given** reduced motion is preferred, **when** the 3D dial renders, **then**
   animation is stripped, the bearing is in `aria-live`, targets are ≥44px, and a
   haptic tick fires only through the existing `haptic_enabled`-aware helper.
5. **Given** mosque results exist, **when** the map renders, **then** markers are
   on the Leaflet layer and the nearest mosque is computed from session lat/lng.

### User Story 4 — A professional venue-picking map (P2)

A host creating a session gets an Uber-grade map: draggable pin, venue search,
"Use my location", smooth camera, premium dark tiles and a 375px bottom sheet.

**Independent test**: `src/test/030-create-map-pin.test.tsx`,
`028-session-venue-location-prompt.test.tsx`, `028-session-pin-back.test.tsx`,
`venue-picker-*`, plus Phase D 375px.

1. **Given** no coordinates, **when** the host tries to advance Basics, **then**
   the existing truthful validation blocks them.
2. **Given** the host drags the pin or picks a venue, **when** coordinates change,
   **then** `form.lat/lng` and the preview agree and `canAdvance(0)` is satisfied.
3. **Given** Mapbox tiles fail, **when** the tile provider detects the error burst,
   **then** it falls back to `carto-dark` and reports the active provider.

### User Story 5 — Instant sessions (P1)

Session list and detail feel instant on back navigation and realtime updates.

**Independent test**: `src/test/030-session-perf.test.tsx`,
`022-se-sessions-filter-perf.test.tsx`, plus Phase D perceived-speed check.

1. **Given** cached session data, **when** the user returns to the page, **then**
   data is shown immediately with `staleTime`/`gcTime`/`placeholderData` and no
   full-screen spinner.
2. **Given** a burst of realtime events, **when** invalidation runs, **then** it
   is coalesced into one query invalidation rather than one per event.
3. **Given** a session without coordinates, **when** detail renders, **then** the
   Leaflet map is not mounted at all.

### User Story 6 — Honest backlog closure (P0)

Every unchecked row from the last three days is either closed with a commit SHA
plus a green focused test, or left open with an explicit reason.

**Independent test**: `src/test/030-r0-audit.test.ts` (contract scan),
`node scripts/build-task-ledger.mjs --check`, `R0_AUDIT.md`.

## Functional Requirements

| ID | Sev | Source | Requirement |
|---|---|---|---|
| FR-030-001 | P0 | owner #1, error report | No actor-scoped queryFn may resolve `undefined`; each has a shape-correct defined fallback; `readForSessionActor`'s generic contract is unchanged. |
| FR-030-002 | P0 | owner #2 | The "YOUR POSITION" panel is absent from session detail; `position`, `savePosition` and lineup/squad data remain. |
| FR-030-003 | P1 | owner #3 Option 1, R028-57, R028-59, R028-45/47/48, FR-028-052/092 | One unified venue/prayer surface with one truthful retry; unavailable ≠ empty; short failure cache; 8s timeout + 429 back-off + cached fallback; cache keyed by session+actor+coords+kickoff; visibility revalidated; provenance and freshness preserved. |
| FR-030-004 | P1 | owner #3 | 24/7 automatic Qibla bearing from location (venue fallback), retained one-tap explicit activation for the live orientation dial, luxury 3D animated dial, haptics, clearer guidance, accuracy tiers, `Approximate` honesty, mosque markers on the map, nearest mosque from session coords. |
| FR-030-005 | P2 | owner #4 | Professional creation map: draggable pin, venue search, geolocation, `flyTo`, 375px sheet, lazy mount, tile fallback; `canAdvance(0)` and venue validation unchanged. |
| FR-030-006 | P1 | owner #5 | All 8 detail queries get `staleTime`/`gcTime`/`placeholderData`; realtime invalidation coalesced; map lazy-loaded. |
| FR-030-007 | P0 | owner #6, template v3 | Full Phase 0→A→B→C→D chain, disjoint lanes, R0 verify-before-build audit, one task ledger, honest proof classes. |

## Non-Functional Requirements

- **NFR-1** No new dependencies; reuse installed `@capacitor/haptics`,
  `framer-motion`, `three`, `leaflet`, `react-leaflet`, `tw-animate-css`.
- **NFR-2** `prefers-reduced-motion` respected; WCAG 2.1 AA targets (≥44px,
  `aria-live`, `role="img"`), RTL/i18n untouched.
- **NFR-3** 375px first; no layout shift on map mount.
- **NFR-4** No production DB migration, no RLS widening, no schema change.
- **NFR-5** No secrets, PII, raw coordinates in analytics; device sensors stay
  on-device; no new telemetry.
- **NFR-6** No local production build, no force push, no hook bypass, no bot
  messages; `NODE_OPTIONS=--max-old-space-size=8192` for tsc/guard.
- **NFR-7** `/version.json` (`build: "unknown"`) is NOT SHA proof; bind on
  GitHub main + Lovable `latest_commit_sha` + `deployment_id`.

## Out of scope

Fully automatic iOS device-orientation permission; live payments / card entry;
QA-inbox and Google/Apple provider consent (T014); real iOS device sensor proof;
deployed Overpass provider proof; production DB writes; edits to applied
migrations; legacy spec debt in 022/004/006/012 beyond honest reporting;
owner-gated 025/026 rows; deleting QA accounts.

## Traceability

| FR | User story | Phase B task | Focused test |
|---|---|---|---|
| FR-030-001 | US1 | T001 (done in Release A) | `030-feed-never-undefined.test.ts` |
| FR-030-002 | US2 | T010 (done in Release A) | `030-position-removed.test.tsx` |
| FR-030-003 | US2 | T020, T021, T022 | `030-venue-unified.test.tsx` (R028-57/59 were verified as already implemented in the server helpers, not new test files) |
| FR-030-004 | US3 | T030, T031 | `030-compass-luxury.test.tsx`, `030-nearest-mosque.test.ts` |
| FR-030-005 | US4 | T040 | `030-create-map-pin.test.tsx` |
| FR-030-006 | US5 | T050 | `030-session-perf.test.tsx` |
| FR-030-007 | US6 | T060, T061 | `030-r0-audit.test.ts` |
