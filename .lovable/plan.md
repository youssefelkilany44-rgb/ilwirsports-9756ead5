## Goal

Replace the current map-only venue picker in **Create Session** with a Sportall-fast, ILWIR-premium **sport-aware venue selector**: a bottom-sheet modal that automatically shows only venues compatible with the host's chosen sport, backed by a real Malaysian venues database with smart search, recents, distance, and a manual fallback.

## Scope

**In:** new `venues` table + seed data, sport-aware filtering, premium bottom-sheet modal, search, recents, manual entry, sport-change reactivity, integration into `sessions.new.tsx` Step 2.
**Out (not asked for):** venue admin CRUD UI, venue images upload, venue reviews/ratings, host-side bookings/availability — keep for follow-up.

## Architecture

```text
sessions.new.tsx (Step 2: Venue)
  └─ <SportVenuePicker sportId={form.sport_id} value={...} onChange={...} />
        ├─ chip "Tap to choose venue"  → opens
        └─ <VenuePickerSheet>
              ├─ Search bar (debounced)
              ├─ Tabs: List ▸ Map (optional)
              ├─ "Recent" rail (localStorage of last 5 chosen venues)
              ├─ "Popular nearby" rail (sport-filtered, sorted by distance + popularity)
              ├─ Full sport-filtered list
              └─ "Add manually" footer → inline form (name, address, optional Google Maps URL)
```

Data flow: `useQuery(["venues", sportId, q, geo])` → `searchVenues` server function → returns rows from `public.venues` joined to `venue_sports` filtered by sport slug + ILIKE on name/city + ordered by haversine + popularity_score.

## Database

New tables (migration):
- `venues`: name, slug, address, city, state, country (default 'MY'), lat, lng, maps_link, indoor (bool), popularity_score (int default 0), image_url, is_active (bool default true), created_by (nullable), source ('seed' | 'host').
- `venue_sports`: many-to-many `venue_id × sport_id` so a multi-sport hub (e.g. Sports Arena) maps to several sports.
- Indexes: `venues(city)`, `venues(is_active)`, `venue_sports(sport_id)`.
- RLS: `SELECT` open to authenticated; `INSERT` for authenticated (host-added rows must set `created_by = auth.uid()` and `source = 'host'`); `UPDATE/DELETE` admin-only.

Seed data (~60–80 real Malaysian venues) inserted via the seed migration covering Football, Futsal, Badminton, Pickleball, Tennis, Basketball, Padel hubs across KL, Selangor, Shah Alam, PJ, Puchong, Klang Valley, Johor, Penang. Names follow Malaysian conventions (Footballhub Central @ Bandar Bukit Puchong, KLCC Courts, Bukit Jalil National Stadium, Time To Tennis, Canopy Club Setia Eco Park, etc.).

## Server Function

`src/lib/venues.functions.ts`:
- `searchVenues({ sportId?, q?, lat?, lng?, limit=40 })` — `requireSupabaseAuth`, returns `{ venues: VenueRow[] }` ordered by `[distance asc, popularity_score desc]` when geo is provided, else `[popularity_score desc, name asc]`.
- `addHostVenue({ name, address, lat, lng, maps_link?, sportId })` — inserts a `venues` row with `source='host'` and a `venue_sports` link, returns the row.

## UI Components

- `src/components/sessions/SportVenuePicker.tsx` — trigger field rendered inside `VenueStep`; shows selected venue name + city + sport chip, "Change" action, and a "No sport yet — pick a sport first" disabled state.
- `src/components/sessions/VenuePickerSheet.tsx` — premium modal:
  - `<Sheet side="bottom">` with rounded-[28px] top, glassmorphism, emerald border-glow, slide-up motion.
  - Sticky search bar with focus glow ring.
  - Sections: Recent, Popular nearby, All venues (sport-tag chip per row).
  - Skeleton rows during fetch; reduced-motion respected.
  - Map toggle (lazy-loaded leaflet) reusing existing `SessionMapView` styling: emerald glowing pins of compatible venues, taps select.
  - Footer "Not finding your venue? Add manually" expands inline form.
- `src/components/sessions/VenueRow.tsx` — icon, name, city·state, sport tag(s), optional distance ("2.4 km"), popularity badge ("Trending" when score ≥ 70).

## Integration

- In `src/routes/sessions.new.tsx`:
  - Replace the `VenueStep` body's text input + `VenueMapPicker` with `<SportVenuePicker>` (still keeps the map underneath in a collapsed state for fine-tuning coords if needed).
  - When a venue is selected, populate `venue_name`, `venue_address`, `lat`, `lng` from the row.
  - When `form.sport_id` changes, reset selected venue if it isn't compatible with the new sport (toast: "Venue cleared — pick a {sport} venue").
  - Persist last-used venues in `localStorage` (key `ilwir.venues.recent.v1`).

## Reactivity & Recents

- Sport change → query refetches with the new `sportId`; modal list updates instantly.
- Recents stored client-side: `{ id, name, city, sport_slugs[], lat, lng, address }[]`, capped at 5, dedup by id.
- Manual venues round-trip through the server fn so they're searchable across devices.

## Premium Design Tokens

- Background: `bg-gradient-onyx` + glass overlay.
- Selected row: emerald-core border + soft `glow-emerald-sm`.
- Barakah Mode ON → extra ambient emerald breathing on the sheet header (uses existing `useBarakahMode` hook).
- All animations gated on `useMotionPreference()` to honour reduced-motion.

## Tests

- `src/test/venues-filter.test.ts` — unit tests for the pure `filterVenuesForSport`, `rankVenues(geo, popularity)`, and recent-venues store (cap, dedup, sport compatibility check).
- E2E happy path covered manually for now.

## Out-of-scope follow-ups

Venue images upload, host-managed venue claims, admin moderation queue, venue ratings.

## Order of work

1. Migration: `venues` + `venue_sports` tables, RLS, indexes, seed data.
2. `searchVenues` + `addHostVenue` server fns.
3. `VenuePickerSheet`, `SportVenuePicker`, `VenueRow` components + recents helper.
4. Wire into `sessions.new.tsx` Step 2; clear venue on incompatible sport change.
5. Unit tests for the pure helpers.
