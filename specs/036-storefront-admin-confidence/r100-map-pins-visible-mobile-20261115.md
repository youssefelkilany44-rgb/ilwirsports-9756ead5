# Spec 036 R100 — mobile map pin visibility group G5 (15 Nov 2026 MYT)

## Baseline / evidence
Production R98 stable UUID `87131b6b-fa3b-4b18-b30f-769788e4597a`, GitHub main/Lovable imported SHA `db70f64412552d7e06c4fdeb8e29b317ca2b80de`. R99 test-only source was subsequently merged/imported SHA `8e8f3962dfdbd27f43a81589551dbe766386cfa3` without republishing unchanged app JS.

Real guest Chrome on R98 using `/sessions/map?mode=discover` at 320/375/535/768 px, repeated 2.0s/4.5s/7.5s after load. 2 valid sessions appeared at ~9.2 km and ~9.5 km from Kuala Lumpur selected-region centre. At 7.5s both map tiles had loaded, no JS errors, but 320/375/535 px map had **0 visible map pins** and a list of 2. At 768px 2 pins showed. This is a viewport/framing failure, not a proof of missing server rows. User previously flagged mobile map clutter and Hosting pins.

R98 map initialised Leaflet at zoom 13, centred on region/GPS. FitBounds only ran in Hosting; Discover never adjusted to actual returned marker coordinates, so offscreen pins stayed outside the small visible map on narrow mobile screens. Hosting fitted only when markers >1 and the asymmetric bottom padding was 180px, less than the actual half-height bottom sheet; single hosted marker was centred behind the sheet.

## R100 grouped fix
- Pure `src/lib/map/map-viewport-fit.ts`: `buildMapFitCoordinates` derives real, valid coordinates. **Discover** includes the honest selected GPS/region origin *and* the fetched session pins, so it does not pretend the user's location moved. **Hosting** fits only owner venue positions, not the viewer's location. Empty marker data or explicitly selected pin never reframes.
- `mapFitPadding`: reserve top search/filter overlay and approximately lower half of viewport for bottom sheet, with responsive side safety; use official Leaflet `fitBounds` `paddingTopLeft`/`paddingBottomRight` and `maxZoom:14,animate:false` on session results.
- Single hosted pin now uses fitted bounds and sits in visible map area, rather than centred at the sheet edge. Existing marker clustering and original coordinates unchanged.
- Updated affected R97 historical contract assertion for new equivalent Hosting semantics. Adds `036-r100-map-pin-visibility.test.ts` 11 focused checks for discovery origin, single hosted marker, selected focus, malformed lat/lng and 320–768 responsive padding. No QR/payment/session data mutations.
- Source based on official Leaflet docs: https://leafletjs.com/reference.html#padding-options and https://leafletjs.com/reference.html#fitbounds-options

## QA and release
- [x] R98 mobile live observation repeated at 2/4.5/7.5 sec, issue confirmed; R100 code and tests in isolated clean worktree branched from R98 then rebased onto R99 merged main.
- [x] R100 targeted 5 suites **40/40 PASS** pre-rebase.
- [ ] Post-rebase tests, full 8GB TypeScript + protected guard, normal PR merge and exact Lovable source/deployment checks.
- [ ] Production Chrome visible pins count at 320/375/535/768 after actual list data arrives; verify selected/hosting and map interactions. No access to signed-in owner's hosted rows yet due plugin internal errors.
