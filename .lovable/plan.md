## Status (as of last build)

- Phase 1 — Schema (ecosystem/region/neighborhood + indexes + trigger): DONE
- Phase 2 — Cascade resolver in `searchVenuesFn` (country → ecosystem → global): DONE
- Phase 3 — Scope badge in `VenuePickerSheet` (`meta.fallbackScope`): DONE
- Phase 4 — Admin Featured/Verified toggle server fn (`setVenueAdminFlagsFn`, has_role gated): DONE
- Phase 5 — Cascade meta contract test (`src/test/venues-cascade-meta.test.ts`): DONE
- Remaining (deferred): `venue_signals` rollup table + pg_cron job; admin UI surface that calls `setVenueAdminFlagsFn`.

## Goal

Make venue discovery global by default (ecosystem → country → region → city → neighborhood), and surface curated rails (Featured, Trending, Popular, Community Favorite, Host Favorite) alongside search — no Malaysia-specific assumptions.


## Phase 1 — Data model (global geo + curation)

Add columns to `public.venues` (nullable, backfillable):
- `ecosystem` text (e.g. `sea`, `emea`, `na`, `latam`, `apac`)
- `country_code` text (ISO 3166-1 alpha-2, lowercased)
- `region` text, `city` text, `neighborhood` text
- `lat` numeric, `lng` numeric (if missing)
- `is_featured` bool default false
- `is_verified` bool default false
- `source` text check in (`curated`,`community`,`host`) default `community`

Indexes:
- `(sport_id, country_code, city)`, `(sport_id, ecosystem)`, `(is_featured)`, geo `(lat,lng)`.

New table `public.venue_signals` (materialized rollup; refreshed nightly or via trigger):
- `venue_id`, `views_7d`, `views_30d`, `favorites_count`, `sessions_count`, `trending_score`, `popular_score`, `updated_at`.

RLS: public SELECT on venues + venue_signals; writes via existing host/admin flows.

## Phase 2 — Discovery resolver (server fn)

`src/lib/venues.functions.ts` — `discoverVenues({ sportId, q, category, geo })`:

Cascade fallback so no country list is hardcoded:
```
neighborhood → city → region → country → ecosystem → global
```

Inputs: user `geo` (lat/lng + reverse-geocoded country_code if available) OR explicit `country_code` from profile/locale. No allow-list.

Per `category` returns ranked rows:
- `featured` → `is_featured = true`, ordered by signals
- `trending` → `venue_signals.trending_score` desc (7d window)
- `popular` → `venue_signals.popular_score` desc (30d window)
- `community` → `source='community'` + `favorites_count` desc
- `host` → `source='host'` + host favorite flag
- `all` → merged curated + nearby + verified

Each level returns up to N; if empty, widen one level. Always returns *something* (global fallback).

## Phase 3 — Client integration

`VenuePickerSheet.tsx`:
- Chip rail already added (All / Featured / Trending / Popular / Community / Host).
- Replace current per-rail local filtering with a single `useQuery(['discover', sportId, category, geo])` calling `discoverVenues`.
- Show resolved scope badge ("Showing: Kuala Lumpur · Malaysia · SEA · Global") so the cascade is visible.
- Empty state per chip: "No {category} venues here yet — showing nearby/global instead" + CTA "Add a venue".

Geo source priority:
1. Browser geolocation (one-time, cached)
2. Profile `country_code`
3. IP-based country (best-effort)
4. None → ecosystem=global

## Phase 4 — Seeding & validation

- Backfill `country_code`/`city` for existing rows from address strings.
- Use Malaysia as the first validation dataset only — no code branches on `MY`.
- Add a admin-only "Mark as Featured / Verified" toggle on venue detail.

## Phase 5 — Tests

- Unit: resolver cascade returns global when country empty.
- Unit: each category filter respects `source`/flags.
- E2E: chip switching swaps rail contents; empty chip shows fallback copy.

## Technical notes

- No country allow-list anywhere in code. Country is data, not enum.
- `venue_signals` refresh: pg_cron hourly job calling a SQL function; cheap because it's aggregates.
- All new columns nullable so migration is non-breaking.
- Keep `nearby` working via PostGIS-style haversine in SQL (we already have lat/lng on sessions).
