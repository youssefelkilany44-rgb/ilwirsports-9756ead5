# Spec 036 R176 — G5 A117/A120 empty map location truth

**Date:** 16 November 2026 MYT. **Owner annotations:** existing A117 (empty/dark discovery map, map/pin/sheet) and A120 (GPS-off UX), not new screenshot IDs. R176 is a narrow derived slice, not a replacement for full mobile provider or location acceptance.

## Direct production evidence before change

- Guest Chrome 375px to `https://ilwirsports.app/sessions/map` returned HTTP 200, 375×812 map region, 8/8 OpenStreetMap tiles loaded (HTTP 200), zero console errors, zero horizontal overflow, 0 markers while browsing **New York**. Thus that particular blank/zero state was a real geography/search mismatch, not failed tile rendering.
- Using the existing **Choose city → Kuala Lumpur** control changed browsing label from New York to Kuala Lumpur, loaded 12 tiles, displayed **two actual session pins** and two nearby results (**RSX 9pm to 11pm** and **Run It Back 5s ok**), zero JS errors/overflow.
- Source already uses Leaflet client import, tile-provider abstraction, cluster pins, city manual picker, synchronized bottom sheet. Do not call A117 "not implemented at all" or promise an unbuilt MapLibre rewrite.
- The empty sheet still claimed **"Your city is quiet right now"** and **"New sessions usually appear in the evening"**, which treats fallback browsing region as confirmed home location and introduces an unsupported schedule assertion.

## Scoped source adjustment

- Pass `shownBrowsePlace` into `BottomSheet` / `EmptyMapState`.
- For a zero result, state exactly **No sessions found while browsing [selected area]**; clarify that the selected browse origin may differ from GPS. Remove unsupported evening timing.
- Expose a 44px accessible **Choose another city** button inside the zero-result sheet. On click, reveal existing city search and collapse bottom sheet to the peek height, so the control is visible rather than covered.
- For GPS denied/unavailable, show **Choose city** within the empty state and explicitly allow browsing without GPS permission. Never auto-request location as a side effect.
- Preserve host-mode empty state, route destinations, map provider, session query semantics, markers, payments and customer data.

## External provider check

- OSMF Nominatim Usage Policy (https://operations.osmfoundation.org/policies/nominatim/) limits its shared API to **1 request/second for the whole app**, user-initiated requests only, valid identification, attribution and caching; client-side autocomplete is forbidden. Existing city input calls the public endpoint on deliberate submit, but an overall traffic throttle/cache/proxy has **not** been verified. Track as a separate G5 provider-scale gate; do not expand automatic geocoding. The public tiles also need appropriate provider attribution and caching policies; source currently displays OSM/CARTO attribution.
- MDN geolocation docs (https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/getCurrentPosition) require secure context and user permission. Denial must not be presented as a guaranteed real GPS location.

## R176 acceptance

- [ ] Source tests, 8GB TS and protected guard, reviewed PR and merge to latest main; no force push.
- [ ] Lovable import exact merged SHA, explicit publish, custom-domain `x-deployment-id`, guest 320/375/505/desktop empty and Kuala Lumpur cases.
- [ ] Full A117/A120 remains OPEN: first-launch region preference, GPS granted/denied, real 320px bottom-sheet snap and selected-pin interaction, Nominatim/provider caps and attribution, tap/keyboard accessibility, no spurious zero from server or falsified distances.
