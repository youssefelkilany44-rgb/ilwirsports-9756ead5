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

---

# SWITCH PROMPT — generated 2026-11-06 14:47 GMT+8

**Step 7 implementation checkpoint (2026-11-06 15:50 MYT):** quick strip now reuses
existing prayer, mosque, weather and AQI functions; cache isolation for indoor
venues is covered; helper logic lives in `src/lib/session-quick-strip.ts`.
Focused strip 12/12; selected session regression 43 passed / 6 skipped; focused
ESLint 0 errors / 0 warnings. Full committed-source guard, branch push and
deploy are still pending at this checkpoint. Read the dated status below as
the original handoff context, not an assertion of current Git HEAD.

Hand-off for the next worker (or same worker resuming). The 7-step Session Page Upgrade
worker prompt has Steps **0–6 committed** and **Step 7 in progress (uncommitted)**.

## Location
- Worktree: `D:/app/ilwirsports2/_codex_work/workspace-move-recovery/session-upgrade`
- Branch: `work/session-upgrade`  ·  HEAD: `c78af8001`  ·  **0 behind / 8 ahead** of `origin/main` (`a3c56233c`)
- Node: managed Node; use local `node_modules/vitest/vitest.mjs` (NOT `npx`). tsc needs
  `NODE_OPTIONS=--max-old-space-size=8192` or it OOMs at 4 GB.

## Done and committed
| Step | Commit | Proof |
|---|---|---|
| 0 Mapbox connect proof + tile fallback 2 err/3 s + "Basic map" | `42b4392df` | runtime 375px HTTP 200 |
| 1 One compass badge + one Enable CTA | `35def6e30` | -28 lines |
| 2 Mosque retry bypass (`refresh`), 60 s TTL, no failure persist | `1540860c6` | `028-nearby-mosque-unavailable` 2/2 |
| 3a Overpass mirror race (parallel, 6 s abort) | `2e37c554e` | `030-mosque-mirror-race` 3/3 + negative control |
| 3b Nearest-3 masjid list, each with Navigate | `c55441900` | `030-mosque-nearest-three` 4/4 |
| 4–5 One US AQI scale + breathing ring; weather facts in words | `0323d18d4` | `028-weather-...air-quality` 8/8, `030-weather-words` 4/4 |
| 6 Per-card `QueryErrorBoundary` + TTL align (weather 15 min, AQI 30 min) | `c78af8001` | `030-card-boundary` 3/3 |

## In-progress / uncommitted (do NOT lose these)
- `src/components/sessions/SessionQuickStrip.tsx` (NEW) — compact strip above MATCHDAY INFO:
  prayer name + time, kickoff delta, weather chips, US AQI, nearest mosque "X min · Navigate".
  Uses existing `getVenuePrayerContext`, `getNearestMosque`, `fetchVenueForecast`,
  and `fetchVenueAirQuality` with shared weather/AQI React Query keys and TTLs;
  these add requests when the strip is mounted, but no new endpoint or migration.
  Mosque walking minutes are approximate straight-line distance at 4.5 km/h,
  not route duration. Prayer/mosque require verified session access.
- `src/routes/sessions.$sessionId.tsx` (MOD) — imports `SessionQuickStrip`, mounts it right
  above `<SessionSectionBoundary section="matchday-info">`.
- `src/test/030-quick-strip.test.tsx` (NEW) — **12 cases** (including weather,
  AQI, mosque directions, denied access, invalid coordinates, indoor AQI-only,
  cached outdoor forecast isolation). Verify fresh result before marking green.
- Test-mock fixes (required BY the Step 6 boundary change, which now renders inside the
  session route): added `QueryErrorResetBoundary` stub to the `@tanstack/react-query` mock in
  `023-session-page-order.test.tsx`, `023-ended-session-state.test.tsx`,
  `session-detail-cta.test.tsx`, `session-detail-hook-order.test.tsx`.

## Next actions (in order)
1. **Re-verify Step 7 locally** (cheap, catches the route edit):
   `node node_modules/vitest/vitest.mjs run src/test/030-quick-strip.test.tsx` → expect 12/12.
2. **Typecheck** the whole project:
   `NODE_OPTIONS=--max-old-space-size=8192 node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` → expect exit 0.
3. **Session-page regression** (the boundary mock fix is the risk):
   `node node_modules/vitest/vitest.mjs run src/test/023-session-page-order.test.tsx src/test/023-ended-session-state.test.tsx src/test/session-detail-cta.test.tsx src/test/session-detail-hook-order.test.tsx src/test/session-state-guarantees.test.tsx` → expect all green.
4. **Commit Step 7 + the 4 test-mock fixes together** (one commit, single logical change —
   the boundary mock fix only exists because of Step 6/7):
   ```
   feat(030 STEP 7): quick strip above matchday info + complete the react-query mocks
   - SessionQuickStrip: prayer name/time, kickoff delta, weather chips, US AQI, nearest
      mosque with Navigate, reusing existing weather/AQI/prayer/mosque functions (no migration)
   - mount it above MATCHDAY INFO on the session route
    - 030-quick-strip 12/12 (verify)
   - add QueryErrorResetBoundary stub to the 4 session-route react-query mocks so the new
     per-card QueryErrorBoundary renders transparently in tests
   - tsc --noEmit exit 0
   ```
5. **Run the pre-push guard** (never `--no-verify`, never `ILWIR_SKIP_PUSH_GUARD`):
   it runs tsc with the 8 GB heap and the project test gate. It must pass.
6. **Push the branch** `work/session-upgrade` to `origin` (this is NOT `main` — allowed):
   `git push -u origin work/session-upgrade`.
7. **Publish via Lovable on this branch** using the deploy tool
   (`mcp__lovable__deploy_project` with `project_id: 30f83fcd-12f5-4c50-9ee3-df47d5332543`,
   branch `work/session-upgrade`). Do NOT use the Lovable chat/agent for any message
   (worker-prompt rule: "no Lovable agent messages").
8. After deploy, read the served `/version.json` and bind evidence to the published SHA +
   `latest_commit_sha` + `deployment_id`. Use evidence classes LOCAL_TESTED /
   LOCAL_RUNTIME_PROVEN / LIVE_DB_PROVEN — never claim "deployed" without that binding.

## Hard constraints (from the 7-step worker prompt + project law)
- **No new migrations, no new tables.** If a server-side weather/AQI TTL cache is wanted,
  STOP and ask the owner (Law 6 / Step 8 Q4). Step 6 only touched client React Query TTLs.
- **Never push to `main`.** Only `work/session-upgrade`.
- **Never type card numbers / write QA credentials to files.** QA was owner-run.
- **Never invent Islamic text** (dua, quote, hadith). Web-search any wording you display.
- **Cite `file:line`** for every claim in commit messages and reports.
- **Do not close owner Node processes** to free memory; give tsc the 8 GB heap instead.

## Open honesty note
Step 6's client-side TTL alignment is real, but there is still **no server-side cache** for
weather/AQI (would need a new server function or cache table — owner approval required). The
per-card boundary is the actual reliability win; one throwing card now costs one card, not the
whole surface.

## If you get a 429 from the model
Stop and hand back. Do not retry in a sleep loop. The work is on disk; resuming is cheap.

## 2026-11-06 remote checkpoint (supersedes the uncommitted/next-action statuses above)

- Step 7 committed as `19ea9fd790beac139a6313ff1db2046b678d0960` and pushed to `origin/work/session-upgrade` after a passing complete pre-push guard (with 8 GB Node heap). Remote `origin/main` remains `a3c56233c7e1af568ba73cb412978c487613f51f`.
- Final focused session suite: 43 passed / 6 skipped (12/12 strip tests); TypeScript and targeted ESLint passed; review, lockfile, closure and guard tests passed.
- Lovable project `30f83fcd-12f5-4c50-9ee3-df47d5332543` still reports `latest_commit_sha` equal to main, and `deploy_project` has no `branch` or `ref` parameter. Lovable `read_file` on the branch/new SHA cannot find `src/lib/session-quick-strip.ts`. To avoid publishing a different revision, no deployment was initiated.
- NOT DONE: Lovable publish of the exact session-upgrade ref, served `/version.json` and `deployment_id` evidence, server-side weather/AQI persistent cache. NEXT: target the exact branch through a supported Lovable deployment mechanism; inspect its published commit and version endpoint.
