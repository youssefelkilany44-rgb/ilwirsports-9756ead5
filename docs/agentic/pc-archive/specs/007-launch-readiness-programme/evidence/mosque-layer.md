# Mosque layer audit — T047 / FR-019

**Status: `partial`.** The audit and the data-honesty guard are proven in this worktree. The rendered
no-pin control was not executed in a browser, so the rendering half of the control is open.

## Where the layer actually lives

The spec names `src/components/deen/`. That directory has **no mosque code**
(`CommunityPrayerCounter`, `DuaSheet`, `GoldDrift`, `PrayerSyncHealthPanel`, `QiblaCompass`). The
mosque layer is split across these files:

| Layer | File | Role |
|---|---|---|
| Data | `src/lib/venue-amenities.functions.ts` | Overpass (OpenStreetMap) lookup. Returns `nearestMosqueLat/Lng/Meters` only when OSM has a mosque within 1 km; otherwise every field is `null` (`empty` object, lines ~50–56). |
| Data | `src/lib/nearest-mosque.functions.ts` | `getNearestMosque` returns `{ found: false }` on a miss. `normaliseNearbyMosques` drops unnamed OSM elements. |
| Render | `src/components/sessions/VenueLiveMapCard.tsx` | Draws the mosque pin only when `nearestMosqueLat` and `nearestMosqueLng` are non-null (line ~311). The mosque chip shows only when `nearestMosqueMeters != null` (lines ~541, ~657). |

## Evidence in this worktree

- `src/test/nearest-mosque-honesty.test.ts` (existing, 3 tests): an unnamed OSM node yields `[]`;
  a named node keeps its real OSM name and link; the old fabricated `"Mosque"` label is rejected.
- Code path read: no mosque data → `null` coordinates → no marker and no chip. No nearest-guess
  fallback exists in `venue-amenities.functions.ts`.

## Not proven here

- The rendered control "a location with no mosque data renders no pin" was **not** executed in a
  browser. Rendering `VenueLiveMapCard` needs Leaflet in a DOM and a live venue. Open.
- The OSM data quality is external and was not sampled.
- `PlayerPrayerCard.tsx` and `VenueLiveMapCard.tsx` also reference the mosque layer; the Barakah
  toggle that switches it on was not walked.

NOT DONE: browser rendering control for the no-pin case; Barakah toggle walk-through at 375px.
