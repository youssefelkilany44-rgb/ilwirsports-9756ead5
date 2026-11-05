# Journey contracts — Spec 030

Each journey names entry, states, exit and its proof class. No journey is called
deployed because a unit test, a push, an HTTP 200 or a DB row exists.

## J1 — Home feed (`/`)

**Entry:** signed-in player, Kuala Lumpur geo, actor id.
**States:**
- loading → skeleton;
- success → rails with `data.sessions`, `data.geo`;
- **degraded (new)** → a server read resolving `undefined` becomes `null`, the
  feed renders its honest empty state and logs nothing new;
- auth error / logged provider error → existing `null` paths;
- unexpected failure → `ReportingErrorBoundary` (`source: "home-feed"`).
**Exit:** bottom nav intact, 0 new console errors.
**Proof:** `030-feed-never-undefined.test.ts` (LOCAL_TESTED) + Phase D 375px
console/error-log diff (DEPLOYED when the SHA is bound).

## J2 — Session detail

**Entry:** host / joined player / permitted guest / unrelated user from list,
map or invite.
**States:** LOADING, LOADED, STALE_SERVING, AUTH_REQUIRED,
PRIVATE_OR_INVITE_REQUIRED, NOT_FOUND, OFFLINE, RETRYABLE_ERROR,
TERMINAL_ERROR (`src/lib/session-detail-state.ts`). A section-only failure is
isolated by `SessionSectionBoundary`.
**Venue/prayer surface:** one card with one fetch and one Retry;
`unavailable` ≠ `empty`; `ok` shows provenance + freshness; host-only content
gated by `isHost`; prayer pills gated by `isHost || isJoinedPlayer`.
**YOUR POSITION:** absent, with `position`/`savePosition` still available to the
lineup flow.
**Exit:** role-appropriate controls preserved; no fabricated prayer times.
**Proof:** `030-venue-unified.test.tsx` (covers R028-57/59 contracts),
`030-position-removed`, `029-session-error-recovery`, `029-session-prayer-mount`.

## J3 — Compass

**Entry:** permitted viewer with session coordinates.
**Automatic (no gesture):** geolocation request where allowed → Qibla bearing
from GPS; on denial/unsupported → bearing from session venue; mosque markers on
the Leaflet layer; nearest mosque from session lat/lng.
**Explicit one-tap:** `orientation.requestPermission()` → live 3D dial; states
`idle | live | denied | unsupported`; listeners removed on unmount;
non-absolute readings ignored; `Approximate` shown when accuracy is low.
**Reduced motion / a11y:** animation stripped, `aria-live` bearing, ≥44px.
**Haptics:** `haptic(12)` via `src/lib/haptics.ts`; graceful no-op on iOS.
**Exit:** honest direction, no claim of sensor precision that was not measured.
**Proof:** `030-compass-luxury`, `030-nearest-mosque`, `028-session-map-compass`,
`028-qibla-lifecycle`, Phase D 375px reduced-motion.

## J4 — Create session (Basics)

**Entry:** host opens `sessions.new.tsx`.
**States:** no coordinates → truthful "Drop a pin or pick a nearby venue…" and
`canAdvance(0)` blocked; picking → draggable pin / nearby search / geolocation;
coords set → `form.lat/lng`, preview and map agree; tile failure → `carto-dark`
fallback; success → Review with venue persisted.
**Exit:** one session row with `venue_name`, `lat`, `lng`; capacity/fee split
unchanged.
**Proof:** `030-create-map-pin`, `028-session-venue-location-prompt`,
`028-session-pin-back`, `028-venue-sheet-mobile`, `venue-picker-*`,
`023-wizard-lineup`.

## J5 — Sessions performance

**Entry:** list → detail → back → detail.
**States:** cached data renders immediately (`staleTime`/`gcTime`/
`placeholderData`); realtime burst → one coalesced invalidation; no map mount
when lat/lng are absent or the section is off-screen.
**Exit:** no full-screen spinner on back navigation.
**Proof:** `030-session-perf`, `022-se-sessions-filter-perf`, Phase D perceived
speed.

## J6 — Backlog audit

**Entry:** coordinator reads `docs/agentic/bus/TASK_LEDGER.generated.md`.
**States:** row has SHA + green test → tick with evidence; row lacks either →
leave open with reason; row is Phase D or owner-gated → leave open tagged.
**Exit:** `R0_AUDIT.md` with per-spec table; generated ledger matches reality.
**Proof:** `030-r0-audit`, `node scripts/build-task-ledger.mjs --check`.

## Proof classes

`LOCAL_TESTED` (focused unit/source test) · `LIVE_DB_PROVEN` (read-only catalog
readback) · `DEPLOYED` (phase D on a bound SHA) · `BLOCKED` (never passed).
No local result may be described as deployed.
