# Premium Venue Picker Redesign

Reshapes `VenuePickerSheet` and introduces a dedicated `/sessions/new/pin` route so location selection feels like a maps/ride‑hailing app instead of an admin form.

## 1. New route: `/sessions/new/pin`

Create `src/routes/sessions/new/pin.tsx` (TanStack file route).

Contents:
- Full-viewport Google Map (existing `VenueMapPicker` extracted/lifted) with user GPS marker + draggable selected pin marker.
- Top safe-area bar: back arrow, "Drop a pin", reverse-geocoded address line, distance from user.
- Bottom sticky CTA card: venue name input, ETA + distance chips, **Confirm venue** button.
- Reads `?return=/sessions/new&sportId=...&name=...` search params; on confirm calls `addHostVenueFn`, then `router.navigate` back with the new venue id passed via a tiny `sessionStorage` handoff (`ilwir.pendingPinVenue`).
- Browser/mobile back works natively; no nested overlays.

Search params validated with Zod via `validateSearch`.

## 2. Picker structure (`VenuePickerSheet.tsx`)

New top-to-bottom order inside the sheet:

```text
┌─ GPS header (sticky) ───────────────────────────┐
│ • Pulse dot + "City, Country · ~12 venues nearby"│
│ • Sport chip · location confidence badge        │
└──────────────────────────────────────────────────┘
[ All | Featured | Trending | Popular | Community | Host | Nearby ]
─────────────────────────────────────────────────────
(All tab only) Search input — secondary, single line
─────────────────────────────────────────────────────
Section feeds (per active chip):
  ⭐ Featured Near You
  🔥 Trending This Week
  🏆 Popular Venues
  ❤️ Community Favourites
  👑 Host Favourites
  📍 Nearby
─────────────────────────────────────────────────────
Footer (collapsed under "More options ▾"):
  • Use "<query>" as custom venue
  • Drop pin on map → navigates to /sessions/new/pin
  • Add manually
```

- Drop‑Pin inline panel (`PinDropPanel`) and `VenueMapPicker` are removed from the sheet. The "Drop pin" button becomes a `<Link to="/sessions/new/pin" search={...}>` that closes the sheet first.
- "Add manually" + "Use as custom" hidden behind a single secondary `<details>` disclosure labeled **More options**.
- Search only renders on the **All** tab (already the case).

## 3. Premium venue row

New `VenueHeroCard` component used in all feed sections:
- 64×64 rounded image (fallback gradient with sport icon).
- Title + verified badge (✓ when `is_verified`), city · distance pill.
- Stats strip: ⭐ rating · 🗓 sessions hosted · 👥 players joined.
- Tap target ≥ 64px; chevron on the right.
- Cascade exclusion already in `computeVenueBuckets` keeps rows from repeating.

Skeleton variant uses existing static `<Shimmer/>` per project memory — no per‑row Framer.

## 4. GPS header

New `<PickerLocationHeader/>`:
- Reads existing `useGeo()` hook (or the picker's current geo state).
- Reverse-geocodes once via the Google Maps connector gateway (`/maps/api/geocode/json`) and caches in React Query (`['reverse-geocode', round(lat,2), round(lng,2)]`, 1h stale).
- Renders: green dot (no looping pulse — per motion policy), "Kuala Lumpur, MY", small `±50m` confidence badge derived from `position.coords.accuracy`, and the active sport name.
- Falls back to "Set your location" + tap-to-request when GPS denied.

## 5. Distance / ETA

- Distance: Haversine helper already in `src/lib/geo.ts`; show as `1.2 km` / `850 m`.
- ETA: lightweight estimate (`distanceKm / 30 * 60` rounded) shown as `~6 min drive`. No Routes API call from the sheet (cheap + offline-friendly); the dedicated `/pin` route uses the real Routes API for accuracy.

## 6. Files

Created:
- `src/routes/sessions/new/pin.tsx`
- `src/components/sessions/PickerLocationHeader.tsx`
- `src/components/sessions/VenueHeroCard.tsx`

Edited:
- `src/components/sessions/VenuePickerSheet.tsx` — remove inline `PinDropPanel`/`VenueMapPicker`, add header, swap rows to `VenueHeroCard`, collapse manual/custom under disclosure, route Drop‑Pin button to new page.
- `public/version.json`

Removed from sheet (kept as exported components for the new route):
- Inline `<PinDropPanel/>` usage.

## 7. Out of scope (this pass)

- No changes to `computeVenueBuckets` ranking math — feeds already populate via `ensureFilled`.
- No changes to analytics event names; existing `venue_picker_*` events stay.
- E2E tests for the new route — can follow once the structure lands.
