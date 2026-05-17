# Phase 3 — Premium Custom Venues

Builds on Phase 1 (hybrid engine) + Phase 2 (pin-drop + recents). This phase turns "custom locations" into first-class, reusable, personal places with premium map styling.

## Scope

### 1. Data model (migration)
Extend `public.venues` with host-personal metadata:
- `nickname text` — short label ("Jooo's Court", "The Cage")
- `is_private boolean default false` — hidden from public venue search
- `is_favorite boolean default false` (per-host) → actually split into a join table `user_favorite_venues(user_id, venue_id, created_at)` so favorites are per-user, not per-venue
- `photo_url text` — custom venue cover photo
- `precision text check in ('exact','approximate','area')` default `'exact'` — exact pin vs approximate area vs city-only
- `area_label text` — free-text neighborhood/area override ("Bukit Bintang area")
- `country text` (already partly there — ensure populated on insert)

New table:
- `user_favorite_venues (user_id uuid, venue_id uuid, created_at)` with RLS: user manages own rows.

Storage bucket: `venue-photos` (public read, host write to own folder).

RLS on `venues`:
- Public + active → readable by all (existing).
- `is_private = true` → readable only by `created_by`, session host inviting via that venue, or invited participants.

### 2. Server functions (`src/lib/venues.functions.ts`)
- `addHostVenueFn` — extend input: `nickname`, `is_private`, `photo_url`, `precision`, `area_label`. Auto reverse-geocode (Nominatim `/reverse`) if `city`/`country` missing.
- `reverseGeocodeFn` — `{ lat, lng } → { address, city, state, country, area }` using Nominatim reverse.
- `listMyVenuesFn` — recent host-created venues (last 20, by `created_at desc`).
- `listFavoriteVenuesFn` — joins `user_favorite_venues`.
- `toggleFavoriteVenueFn` — upsert/delete favorite.
- `updateHostVenueFn` — host edits own venue (nickname, label, photo, precision, privacy).
- `uploadVenuePhotoFn` — signed upload URL into `venue-photos/{userId}/...`.

### 3. UI — `VenuePickerSheet.tsx`
New sections in empty/idle state (stacked, scrollable):
1. **Favorites** ⭐ — chip/card row of favorited venues.
2. **My recent places** — host-created venues, with nickname-first display.
3. **Recent searches** (existing).
4. **Browse sport venues** (existing default list).

Per-result row enhancements:
- Show nickname (large) + real name (muted) + area/city + distance + 🔒 if private.
- Long-press / overflow → favorite toggle, edit nickname, mark private.

`PinDropPanel` upgrades:
- On pin move → debounced `reverseGeocodeFn` → autofill name suggestion + city + country + area.
- Form fields: nickname, photo upload, precision selector (Exact pin / Approximate area / City only), private toggle.
- "Save to my places" persists via extended `addHostVenueFn`.

### 4. Map styling (`SessionMapView.tsx` + new `VenueMapPicker` polish)
- Switch tiles to **CartoDB dark-matter** for dark emerald base.
- Custom **glowing pin** via `L.divIcon` with sport icon (⚽ 🏸 🏀 🎾 🏐 🏃) in an emerald-glow ring.
- Smooth `flyTo` (1.2s ease) on selection.
- Pin-drop marker shows pulsing emerald halo.

### 5. Display semantics
Result rows show: nickname → name → `area · city · country` → `· 2.4 km`.
Precision badge: "Exact" / "Approx." / "Area".

## Technical notes

- Reverse geocode uses same Nominatim endpoint already wired; add `/reverse?lat=&lon=&format=jsonv2`.
- Favorites/recents lists are pre-loaded on sheet open via parallel `useQuery`s.
- Photo upload uses existing Supabase Storage pattern; bucket created in the same migration.
- Sport icon mapping lives in a new `src/lib/sport-icons.ts` to keep marker rendering pure.
- All new fields are nullable / defaulted → no breaking change to existing rows.

## Out of scope (later phase)

- Venue reviews/ratings
- Crowd-sourced venue verification
- Multi-photo galleries
- Indoor/floor maps

---

**Confirm and I'll start with the migration + storage bucket, then ship server fns + UI in one pass.**