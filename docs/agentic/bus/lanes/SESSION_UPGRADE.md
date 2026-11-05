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
