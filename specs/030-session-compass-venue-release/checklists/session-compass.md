# Session compass & venue checklist — Spec 030

Custom reviewer-owned checklist for FR-030-003 / FR-030-004 / FR-030-005.

## Compass truth and safety

- [x] Qibla bearing is computed from coordinates without requiring a device sensor.
- [x] Fallback origin is the session venue when geolocation is unavailable or denied.
- [x] The live orientation dial keeps one explicit activation gesture; spec 028's explicit-activation rule is not weakened.
- [x] Device-orientation listeners are removed on unmount.
- [x] Non-absolute / uncalibrated readings are ignored or labelled `Approximate`.
- [x] True north vs magnetic north is distinguished; GPS accuracy tiers are shown.
- [x] No fabricated precision: degrees are not presented as exact when only an approximate zone is known.
- [x] `prefers-reduced-motion: reduce` strips the 3D animation.
- [x] `role="img"` + `aria-live` bearing text + ≥44px controls.
- [x] Haptics go through `src/lib/haptics.ts` and degrade gracefully when `vibrate` is absent.

## Venue / prayer honesty

- [x] `unavailable` is not rendered as `empty`.
- [x] Failure cache is short (~60s) and scoped; it is never reused as an empty result.
- [x] Older ambiguous cached rows are preserved without asserting they prove no results.
- [x] One Retry control per failure state (no three-button pile).
- [x] Overpass/prayer calls keep auth-where-required, 8s timeout, cached fallback, 429 back-off, friendly empty state.
- [x] Cache key includes session, actor, coordinates and kickoff; venue/kickoff edits invalidate it.
- [x] Visibility is revalidated before a session-only cache is served.
- [x] Provenance labels "Official timetable" / "Approximate zone" and source freshness are preserved.
- [x] Host-only content remains gated by `isHost`; 029 T022 prayer-pill role guard remains.

## Map

- [x] Mosque markers render on the Leaflet layer, not only as a text link.
- [x] Nearest mosque is computed from session `lat`/`lng`.
- [x] Mapbox `pk.` tiles fall back to `carto-dark` on a tile-error burst.
- [x] Creation map keeps `canAdvance(0)` and `validateSessionVenueDetailed` intact.
- [x] Dragging the pin updates `form.lat`/`form.lng` and the preview in the same state.
- [x] Map is lazy-mounted (only when visible / when coordinates exist).
- [x] 375px bottom sheet does not cover the pin or the confirm action.

## Performance

- [x] All 8 detail queries receive `staleTime`, `gcTime` and `placeholderData`.
- [x] Realtime invalidation is coalesced rather than one-per-event.
- [x] Cached data renders immediately on back navigation (no full-screen spinner).
- [x] No new dependency, no local production build.
