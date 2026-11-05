# PRD — Spec 030 Session compass, venue & feed release

**Status:** Phase 0 complete. **Input:** `OWNER_INPUT.md`, production error report,
four screenshots, repo + live DB read-only findings. **Date:** 2026-11-05.

Every claim carries an evidence tag: **VERIFIED** (file:line / command / read-only
DB), **ASSUMED** (needs Phase D), **UNKNOWN** (owner decision needed).

## 1. Problem & why now

- A P0 production crash is live on `/`: a TanStack Query v5 queryFn resolves
  `undefined` and throws `"<queryHash> data is undefined"` into
  `ReportingErrorBoundary` (`source: "home-feed"`). **VERIFIED** — error report
  2026-11-05T11:26:42Z; `src/routes/_tabs.index.tsx:1201`;
  `src/lib/session-query-actor.ts:43`.
- Session detail shows the same venue/prayer/mosque information in up to six
  separate cards, each with its own fetch and Retry, so the player sees three
  "unavailable" messages and three Retry buttons for one failed provider call.
  **VERIFIED** — mounts at `sessions.$sessionId.tsx:1995, 2006, 2012, 2021, 2034, 2190`.
- The Qibla compass is a flat 80px dial labelled APPROXIMATE that needs an
  explicit "Enable compass" tap and offers no haptics, guidance or 3D depth;
  mosque results are a text link, not markers on the map. **VERIFIED** —
  `PremiumSessionMap.tsx:1544-1845`.
- Venue picking when creating a session is a plain Leaflet pin sheet with no
  drag-to-place, no smooth camera, no premium feel. **VERIFIED** —
  `sessions.new.tsx` Basics step, `VenuePickerSheet.tsx:1714-1733`.
- Session detail has eight `useQuery` calls with zero `staleTime` / `gcTime` /
  `placeholderData`, plus two realtime channels and an eagerly mounted Leaflet
  map — the perceived lag the owner reported. **VERIFIED** —
  `sessions.$sessionId.tsx:403,463,504,656,738,763,784,795,725,860,2034`.
- The owner reports "a lot of things not implemented last three days". **VERIFIED**
  as 384 unchecked rows across 32 `specs/*/tasks.md`; most are Phase C/D or
  owner-gated, not Phase B.

**Why now:** the crash is live, the release is published at `0188d3dfe`, and the
owner asked for one honest, evidence-led sweep rather than another partial wave.

## 2. Users / personas

| Persona | Need | Notes |
|---|---|---|
| Free / Plus player (375 px, MYT, Kuala Lumpur) | Home feed that never crashes; session detail that loads instantly; one honest prayer/venue surface | QA identity `tariq.ibrahim.qa.20260909@gmail.com` is the exact uid in the crash report |
| Host | Create a session with a professional map; see accurate venue/prayer info; keep capacity & lineup authority | `qa-admin@ilwirsports.app` |
| Signed-out guest | Home and public session pages without auth errors | Phase D persona |
| Admin | Admin console + QA parity | `qa-admin@ilwirsports.app` |
| Accessibility user | reduced motion, screen-reader bearing text, 44px targets | spec 028 R028-45 |

7 locales, RTL, 375 px first. **ASSUMED** for locale coverage until Phase D.

## 3. Goals (measurable)

| ID | Goal | Metric |
|---|---|---|
| G1 | Zero `data is undefined` reports on `/` | 0 new errors in Phase D error-log diff; RED→GREEN regression suite |
| G2 | YOUR POSITION panel gone from session detail | 0 occurrences in route source + 375px screenshot; position write path intact |
| G3 | One venue/prayer surface with one truthful retry | ≤1 Retry control per failure state; unavailable ≠ empty; cache keyed by venue+kickoff |
| G4 | 24/7 automatic Qibla bearing + optional live 3D dial | bearing computed on view without a sensor; ≤1 tap for the live dial; haptic on lock; `Approximate` only when uncalibrated |
| G5 | Mosque markers on the map + nearest-to-session | markers rendered on the Leaflet layer; nearest computed from session lat/lng |
| G6 | Premium creation map | draggable pin, venue search, "Use my location", `flyTo`, 375px bottom sheet, lazy mount; `canAdvance(0)` unchanged |
| G7 | Instant sessions | all 8 detail queries have staleTime/gcTime/placeholderData; one coalesced realtime invalidation; map lazy-loaded |
| G8 | Honest backlog | `R0_AUDIT.md` with per-spec rows, SHA + test evidence; no box ticked without both |

## 4. Non-goals

- No production DB migration, no schema/catalog change, no RLS widening.
- No new dependencies (all required libs already installed). **VERIFIED** —
  `@capacitor/haptics`, `framer-motion`, `three`, `leaflet`, `react-leaflet`,
  `leaflet.markercluster`, `tw-animate-css`, `src/lib/haptics.ts`.
- No local production build, no force push, no hook bypass, no bot messages.
- No live payments, no card entry, no QA-account deletion, no credentials in files.
- No fully automatic iOS device-orientation sensor (browser constraint).
- No re-fetching `/version.json` for SHA proof (`build: "unknown"` by design).

## 5. Journeys (screen by screen)

**Home `/`** — entry: signed-in player with Kuala Lumpur geo. States: loading
(skeleton), success (rails), **degraded** (provider returns undefined → `null`,
feed renders empty honestly), error (existing boundary). Exit: nav intact, no
new console error. **G1.**

**Session detail** — entry from list/map/invite. States: loading, loaded,
restricted/missing/unavailable (distinct per `classifySessionDetail`), offline,
retryable. The venue/prayer surface collapses weather, prayer pills, Qibla,
mosque and compass into ONE card with ONE retry; host-only content gated by
`isHost`. **G2/G3/G4/G5/G7.**

**Create session, Basics** — entry: host opens wizard. States: no coords
(blocked with truthful copy), picking (draggable pin + search + geolocation),
coords set (map preview), error (tile fallback to `carto-dark`), success
(`canAdvance(0)` satisfied). **G6.**

**Backlog audit** — entry: coordinator reads ledger. States: row has SHA+test
(tick with evidence), row has neither (leave open with reason), row is Phase D
or owner-gated (leave open, tagged). **G8.**

## 6. Features / MoSCoW

**Must:** FR-030-001 feed never undefined · FR-030-002 position panel removal ·
FR-030-003 unified venue/prayer surface + truthful retry (R028-57, R028-59) ·
FR-030-007 Spec Kit ABCD + R0 audit · no fabricated precision, provenance labels
preserved.

**Should:** FR-030-004 core (24/7 auto bearing from location, accuracy tiers,
mosque markers, nearest mosque, one-tap live dial) · FR-030-006 sessions
performance · FR-030-005 functional creation map (drag pin, search, geolocation).

**Could:** FR-030-004 polish (CSS 3D dial, spring animation, haptics, richer
guidance) · FR-030-005 polish (`flyTo` easing, skeleton pin, premium tile styling).

**Won't:** fully automatic iOS orientation, prod migration, live payments,
new dependencies, legacy spec debt beyond honest reporting.

## 7. UX / UI direction

- Reuse existing components first; no invented design system. Tokens:
  `--primary` emerald (`src/styles.css:141,158`), gold/amber for prayer, mist/pearl
  text, `rounded-2xl` cards, 44px minimum targets.
- Compass: presentational `LuxuryQiblaCompass.tsx` + `compass.css`; CSS
  `perspective`/`rotateX`/`rotateY`, conic-gradient dial, layered shadows,
  `framer-motion` spring; `@media (prefers-reduced-motion: reduce)` strips motion;
  `role="img"` + `aria-live` bearing text.
- Haptics: existing `haptic(12)` from `src/lib/haptics.ts` (respects
  `haptic_enabled` + cooldown); graceful visual pulse on iOS where `vibrate` is
  absent.
- Exact copy per state, no fabricated precision: `Approximate` when
  uncalibrated; "Official timetable" vs "Approximate zone" provenance retained;
  "Mosque directory is unavailable" vs "No mosques found nearby" kept distinct.
- 375 px first, then 768/1280; RTL and 7 locales in Phase D.

## 8. Data, integrations, privacy, security, money

- Reads only: existing `getDiscoveryFeed`, `getSessionDetail`, `listNearbySessions`,
  `listMySessionsGrouped`, `searchChatsUniverse`, prayer/Overpass helpers,
  `geocode.server.ts`, `map-directions.functions.ts`.
- Overpass/prayer calls: auth where required, 8s timeout, cached fallback, 429
  back-off, friendly empty state (`FR-028-052`). Short failure cache ~60s;
  unavailable is never cached as empty. Cache key
  `sessionId + actor + lat + lng + start_at`; revalidate visibility before serving
  (R028-47/48).
- Location/orientation stay on the device; no new telemetry, no raw coordinates
  in analytics. Device-orientation permission remains an explicit user gesture
  on iOS (spec 028 R028-45 explicit-activation rule).
- Server-side authorization unchanged; no RLS widening; payment/QR/capacity
  authority untouched. HitPay sandbox only. No card numbers typed by agents.

## 9. Risks & assumptions

| Risk | Mitigation | Tag |
|---|---|---|
| Shape-wrong fallback in a queryFn can crash a different screen | Each fallback matches the query's real shape (`null`, `[]`, empty page, empty Set, SERVICE_FAILED payload); 19 focused suites | VERIFIED in Release A |
| "Automatic" compass impossible on iOS Safari | Auto bearing from GPS/venue 24/7; live dial keeps one explicit tap; honest labelling | VERIFIED browser constraint |
| Mapbox `pk.` token may not reach the Lovable build | `carto-dark` fallback already built into `tile-provider.ts:52-75`; Phase D network check | ASSUMED |
| Consolidating six mounts could drop host-only or role-gated content | `VenuePrayerSurface` gates host content by `isHost`; existing focused tests for each card | ASSUMED until Phase B |
| 384 open rows cannot all be closed honestly | R0 audit ticks only SHA+test-backed rows; rest left open with a reason | VERIFIED |
| Deploy SHA cannot be proven by `/version.json` | Bind on GitHub main + Lovable `latest_commit_sha` + `deployment_id` | VERIFIED |

## 10. Open questions (owner, only if they block)

- Should a cancelled-but-unexpired Elite outrank an active Pro membership on the
  profile? (Found in the QA run; product decision, not a defect.)
- Is a QA inbox / interactive Google+Apple consent available for `T014`?
  Otherwise T014 stays BLOCKED.

## 11. Out of scope

Specs 022/004/006/012 legacy rows, owner-gated 025/026 rows, real iOS device
proof, live payment journeys, production DB writes, and any change to applied
migrations.
