## Goal
Level up the public `/[sport]-[city]` pages into a premium, location-aware, deeply cross-linked SEO surface — plus add automated JSON-LD validation to SEO scan results.

## 1. "Near me" + distance sorting on city pages
- Add a client-only `<NearMeControl>` to `PublicCityPage` that:
  - Requests `navigator.geolocation` (with a "Use my location" button — no auto-prompt)
  - Persists last coords to `localStorage` (`ilwir:nearme:v1`) so it survives reload
  - Lets user pick a radius (5 / 10 / 25 / 50 km) and toggle "Sort by distance"
- Extend `seo-public.functions.ts` `PublicSessionLite` / `PublicClubLite` / `PublicTournamentLite` to include `lat`, `lng` when available
- Compute haversine client-side via existing `src/lib/geo.ts`; render distance pill using `formatDistance` from `src/lib/distance.ts`
- When sort-by-distance is active, sort sessions / clubs / tournaments ascending by distance and hide items outside radius
- Empty-state hint when nothing within radius ("Widen to 25 km" CTA)

## 2. Premium city-page modules (lightweight + crawlable)
On each city page, add 4 new collapsible-but-SSR-rendered sections (full markup ships in HTML — `<details open>` keeps content crawlable):
- **Beginner sports in {city}** — curated chips linking `/{beginner-sport}-{city}` (badminton, futsal, padel, pickleball, hiking)
- **Casual & social sports in {city}** — same pattern, social-first sports
- **Women's sports in {city}** — links to women-friendly sessions filter + women-sports blog
- **Sports community Malaysia** — short copy block + link to `/sports-community-malaysia` blog + `/sports-malaysia` hub

Each module is ~6 lines of copy + 4-8 internal links — fast, crawlable, no JS required.

## 3. Internal-link block (reusable)
- New component `src/components/seo/InternalLinkGraph.tsx`
- Renders a 4-quadrant card: Clubs / Athletes / Sessions / Tournaments — each lists 3-5 items from the page's loader data plus a "See all" link to the relevant hub
- Used at the bottom of `PublicCityPage` (replacing the current flat "Explore the network" list) and also drop into `/club/$clubId`, `/tournament/$id`, `/u/$handle` pages

## 4. JSON-LD validation in SEO scan
- New file `src/lib/seo-jsonld-validate.ts` with `validateJsonLd(graph)` that checks required fields for each `@type`:
  - `SportsClub`: name, url, location.address
  - `SportsEvent`: name, startDate, location, eventStatus
  - `Person`: name, url
  - `BreadcrumbList`: itemListElement with position + name + item
  - `FAQPage`: mainEntity[] with name + acceptedAnswer.text
- Returns `{ ok, errors: [{ type, missing[] }] }`
- New server route `src/routes/api/public/seo-jsonld-check.ts` (GET `?path=/futsal-kuala-lumpur`) that fetches the page HTML, extracts `<script type="application/ld+json">` blocks, runs `validateJsonLd`, and returns JSON
- Surface in SEO findings via a small `src/lib/seo-jsonld-findings.ts` helper that the SEO scan can call per-route — and a one-shot vitest `src/test/seo-jsonld-validate.test.ts` that asserts every static SEO route emits valid graphs

## Technical notes
- All new sections respect motion policy (no animated bg, no looping glows) and use existing `border-gold/20 bg-card/40 backdrop-blur-md` tokens
- `<NearMeControl>` mounted with `"use client"`-style guard (typeof window check) to avoid SSR mismatch
- Distance/radius preferences go in `localStorage` only — never URL, to keep canonical SEO URLs clean
- Internal-link blocks render `<Link>` for typed routes and `<a>` for parameterized `/[sport]-[city]` slugs (TanStack `Link` can't infer those)

## Files to add/edit
- add `src/components/seo/NearMeControl.tsx`
- add `src/components/seo/CityDiscoveryModules.tsx`
- add `src/components/seo/InternalLinkGraph.tsx`
- add `src/lib/seo-jsonld-validate.ts`
- add `src/routes/api/public/seo-jsonld-check.ts`
- add `src/test/seo-jsonld-validate.test.ts`
- edit `src/components/seo/PublicCityPage.tsx` (wire NearMe + new modules + replace network grid)
- edit `src/lib/seo-public.functions.ts` (add lat/lng to lite types)
- edit `src/lib/seo-public-meta.ts` (no schema changes — already emits the 5 types; just confirm shape)
