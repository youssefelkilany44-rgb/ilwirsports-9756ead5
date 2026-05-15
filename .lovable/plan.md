# Smart Global Location Intelligence

A multi-layer location resolver that personalizes ILWIR per country/city without forcing GPS, with a clean fallback chain and user override.

## Resolution chain (priority order)

1. **User-saved region** — `profiles_private.preferred_country` / `preferred_city` (manual override always wins).
2. **Last-selected region** — `localStorage` (`ilwir.region.v1`).
3. **Device locale** — `navigator.language` → country hint (e.g. `en-MY` → MY).
4. **Timezone** — `Intl.DateTimeFormat().resolvedOptions().timeZone` → country map (`Asia/Kuala_Lumpur` → MY, `Africa/Cairo` → EG, etc.).
5. **IP geolocation** — server-side via Cloudflare request headers (`cf-ipcountry`) read in a TanStack server fn. No third-party API, no key.
6. **Optional precise GPS** — only requested when a feature explicitly needs distance ("Find sessions near me", live map, distance sort). Never on app launch.

Each resolved location carries a **confidence + source** tag: `gps | user | ip | timezone | locale | default`.

## Database

New columns on `profiles_private`:
- `preferred_country` text (ISO-3166 alpha-2)
- `preferred_city` text
- `preferred_currency` text
- `location_source` text (last-known source label)

New table `country_sports` (seeded):
- `country` (PK), `top_sports` text[], `currency`, `default_city`

Seed: MY (badminton, futsal, football, RM, KL), EG (football, EGP, Cairo), GB (football, tennis, basketball, GBP, London), ID (futsal, badminton, IDR, Jakarta), TR (football, TRY, Istanbul), US (basketball, USD, New York), SG (badminton, football, SGD, Singapore), AE, SA, IN, etc.

`venues` already has `country` + `city` — we'll filter by resolved country.

## Server function

`src/lib/location.functions.ts`:
- `resolveLocationFn()` — reads `cf-ipcountry` from request headers (Cloudflare workerd injects it), returns `{ country, source: 'ip' }`. Falls back to `null` on local dev.
- `setRegionFn({ country, city? })` — persists to `profiles_private` for signed-in users.
- `getCountryProfileFn({ country })` — returns top sports + currency + default city from `country_sports`.

## Client resolver

`src/lib/location.ts`:
- `resolveRegion()` — runs the priority chain, caches result in `localStorage` with TTL, returns `{ country, city, currency, source, confidence }`.
- `LOCALE_TO_COUNTRY` and `TIMEZONE_TO_COUNTRY` maps (compact, ~80 entries covering major timezones).
- `useRegion()` hook — exposes region + `setRegion(country, city)` override.
- `requestPreciseLocation(reason)` — wraps `navigator.geolocation` only when explicitly invoked, with reason-based UX copy.

## UI

- **`RegionPicker.tsx`** — chip in header showing flag + country name, opens a sheet to search/select country & city. Emerald glow, motion-safe transitions.
- **`LocationPermissionPrompt.tsx`** — contextual inline prompt ("Enable location to see distance to this venue"), never a global modal at launch.
- **Home wiring** — `LiveNearYou` and venue/recommendation queries now accept `country` from resolver instead of relying solely on GPS. When GPS available, distance ranking turns on; otherwise rank by popularity within the resolved country.
- **Currency** — fees throughout the app format using resolved currency (fallback MYR).

## Privacy & UX rules

- No GPS prompt on launch, on home page mount, or on first session view.
- GPS only requested by explicit user action ("Show distance", "Find near me", map view).
- Denial is silent — fallbacks continue to drive the experience.
- "Change region" always one tap from the header.

## Tests

`src/test/location-resolver.test.ts`:
- Locale → country mapping
- Timezone → country mapping
- Priority order (user > saved > locale > timezone > ip > default)
- Confidence labels per source
- Currency selection per country

## Out of scope

- Live cinematic map transitions / Barakah ambient motion (visual polish — separate pass)
- Per-city venue auto-seeding for every country (only schema + filter; seeding is a content task)
- ML-based personalization (uses simple `country_sports` table for now)

## Files

**Migrations:** add columns to `profiles_private`, create `country_sports` + seed.
**Created:** `src/lib/location.ts`, `src/lib/location.functions.ts`, `src/components/location/RegionPicker.tsx`, `src/components/location/LocationPermissionPrompt.tsx`, `src/test/location-resolver.test.ts`.
**Edited:** `src/routes/__root.tsx` (provider), `src/routes/_tabs.index.tsx` (region chip + pass country to feeds), `src/lib/home.functions.ts` (filter by country), `src/components/sessions/SportVenuePicker.tsx` (country-aware), `src/lib/venues.functions.ts` (country filter param).
