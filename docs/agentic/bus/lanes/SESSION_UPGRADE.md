# Lane SESSION_UPGRADE — STEP 0 file map

Branch `work/session-upgrade`, base `origin/main` = `a3c56233c`. All evidence below
was read from `origin/main`, not from an older worktree HEAD.

## What each file does

| File | Role | Verified fact |
|---|---|---|
| `src/lib/qibla.ts` | Pure bearing maths + coord validation | imported by the compass components |
| `src/components/deen/QiblaCompass.tsx` | Deen-page compass (idle/live/denied/unsupported) | separate surface from the session card |
| `src/components/sessions/LuxuryQiblaCompass.tsx` | Session 3D dial added by Spec 030 | `:128` CTA "Activate live compass"; `:176` `Approximate` badge |
| `src/components/sessions/PremiumSessionMap.tsx` | Venue map + Qibla card + mosque markers | `:1715` second "Enable compass" button; `:1702` second `Approximate` badge |
| `src/lib/nearest-mosque.functions.ts` | Server mosque lookup + 2-layer cache | `:44` `HIT_TTL_MS` 30 d, `:45` `MISS_TTL_MS` 30 min, `:48` `UNAVAILABLE_TTL_MS` 5 min |
| `src/components/sessions/PlayerPrayerCard.tsx` | Player prayer + nearest mosque card | retry buttons now suppressed when `embedded` (commit `1c072ef48`) |
| `src/components/sessions/PrayerContextPanel.tsx` | HOST-ONLY reminder transparency | pure consumer of `getVenuePrayerContext` |
| `src/components/sessions/NextPrayerLine.tsx` | Shared "next prayer" line formatter | used by map + prayer panel |
| `src/components/sessions/WeatherCompanion.tsx` | Weather + AQI cards | `:131`, `:217` `useState<AqiScale>("eu")`; `AqiScaleToggle` at `:523` |
| `src/components/sessions/VenueLiveMapCard.tsx` | Create-session venue preview | Leaflet + `flyTo`, draggable pin from Spec 030 |
| `src/components/sessions/VenueMapPicker.tsx` | Create-session picker sheet | 24 KB, search + drop pin |
| `src/lib/weather.ts` | Open-Meteo weather fetch | hourly `precipitation_probability` already present |
| `src/lib/map/tile-provider.ts` | Mapbox→CARTO tile fallback | `:52-53` env token must start `pk.`; `:66` waits for **>6** errors in 5 s |
| `src/routes/sessions.$sessionId.tsx` | Session detail route | mounts `VenuePrayerSurface` once |
| `src/routes/sessions.map.tsx` | Map discovery page | uses `deriveMapMarkers` |

## Confirmed defects (the spec's claims, verified)

1. **Two compass CTAs**: `LuxuryQiblaCompass.tsx:128` and `PremiumSessionMap.tsx:1715`.
2. **Two `Approximate` badges**: `LuxuryQiblaCompass.tsx:176` and `PremiumSessionMap.tsx:1702`.
3. **EU/US AQI toggle**: `WeatherCompanion.tsx:131,217` default `"eu"`, toggle at `:523`.
4. **Retry cannot bypass the miss cache**: `nearest-mosque.functions.ts:45` 30-min
   miss TTL and `:48` 5-min unavailable TTL, with no `refresh` input.
5. **Tile fallback is too slow**: `tile-provider.ts:66` requires >6 errors in 5 s
   before switching to CARTO (spec wants 2 errors in 3 s + "Basic map" label).

## Caches and TTLs (STEP 6 target)

| Source | Current | Target |
|---|---|---|
| weather | React Query staleTime only | server cache 15 min + stale-if-error |
| air quality | 2 h client staleTime | 30 min + stale-if-error |
| prayer | 24 h hit / 60 s miss (already) | 24 h + stale-if-error |
| mosque | 30 d hit / 30 min miss / 5 min unavailable | 30 d hit / **60 s miss, memory only** + `refresh` |

No new database table or migration is planned. If one becomes necessary, work
stops and the owner is asked (Law 6 / STEP 8 Q4).

## STEP 1 runtime proof — 2026-11-06 01:50 MYT (375×812, live build)

Mapbox is connected to Lovable with the owner's own credentials (screenshot) and the
documented env var is `VITE_LOVABLE_CONNECTOR_MAPBOX_PUBLIC_TOKEN`
(https://docs.lovable.dev/integrations/mapbox), exactly what `tile-provider.ts:52` reads.

Measured on the live session page:

- container class `ilwir-map-provider-mapbox` → Mapbox is the active provider;
- tile request `api.mapbox.com/styles/v1/mapbox/dark-v11/...@2x` → **HTTP 200**;
- 1 tile in the layer, 1 loaded, 0 broken; container 257×318.

So the map is NOT empty. The visual "glow dot" has three real causes:

1. **The map is inside the collapsed MATCHDAY INFO accordion** by default, so the
   section looks like a heading with no map until tapped.
2. **Overlay cards cover most of the map** at 375 px: the LIVE VENUE card, the weather
   chips (24° · Rain, feels 29°, 98%, 1 km/h) and the "Showers possible…" badge sit on
   top of the tiles, leaving a small strip visible. This matches the owner's screenshot.
3. A **second mosque error** renders below the map ("Mosque directory is unavailable.
   Try again in a few minutes.") in addition to the card's "Couldn't reach the mosque
   directory." + Retry.

Also observed and recorded as defects:
- the prayer card prints **raw coordinates** `(3.193, 101.717)`, which the project
  knowledge explicitly forbids ("no raw coordinates");
- the mosque Retry cannot work because failures are cached for 5 minutes
  (`UNAVAILABLE_TTL_MS`) and there is no `refresh` bypass — Step 2 fixes this.

Code-side hardening shipped in this step: fallback after **2 tile errors in 3 s**
(was 7 in 5 s) and a visible **"Basic map"** label whenever CARTO serves the tiles.

## STEP 2 mosque fix — 2026-11-06 02:30 MYT

Live evidence: the card showed "Couldn't reach the mosque directory." + Retry, and a
second identical error rendered below the map. Retry could not work because failures were
cached (`UNAVAILABLE_TTL_MS` 5 min in memory **and** upserted into
`nearest_mosque_cache`), and there was no bypass input.

Shipped:
- failure TTL 5 min → **60 s**, miss TTL 30 min → **60 s** (memory only);
- failures are **no longer written** to `nearest_mosque_cache` (only hits and genuine
  empty results are persisted);
- new optional `refresh: boolean` on both `getNearestMosque` and `listNearbyMosques`; when
  true the memory and DB caches are skipped;
- both Retry paths pass it: `PremiumSessionMap.tsx` uses `mosquesAttempt > 0`,
  `PlayerPrayerCard.tsx` uses `mosqueNonce > 0`.

Tests: `028-nearby-mosque-unavailable` 2/2 now asserts the failure is NOT persisted and
that `refresh: true` reaches upstream again; mosque set 22/22; `tsc --noEmit` silent.

Still open in this step: racing the top two Overpass mirrors (sequential fallback is a
latency trap — one mirror took 35.5 s to return 500), nearest-3 list UI with Navigate, and
crescent markers.
