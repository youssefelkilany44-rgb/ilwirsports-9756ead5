# Research — Spec 030

All findings are read-only and reproduced from the release tree at
`0188d3dfe` (plus Release A hotfix). Evidence tags: VERIFIED / ASSUMED / UNKNOWN.

## R1 — TanStack Query v5 undefined contract (VERIFIED)

`src/routes/_tabs.index.tsx:1201` returned the server-fn result verbatim;
`src/lib/session-query-actor.ts:43` is `return data;`. Query core throws
`${queryHash} data is undefined` when `data === undefined`. The catch branches
at `:1203/:1205` already return `null`, so only a *resolved* undefined escapes.
`src/lib/discovery.functions.ts:165-175` always returns a defined object, which
points at a server-function transport/Response serialization edge
(`src/integrations/supabase/auth-middleware.ts` throws `Response`s;
`src/lib/query-client.ts:80-84` documents the `[object Response]` shape).
Existing helper `actorChangedQueryResult(undefined) → null`
(`session-query-actor.ts:26`) proves the intended contract.

**Decision**: normalise at the call site with a shape-correct `?? fallback`, not
inside the generic `readForSessionActor` (a global `null` would break
`baseRows.map` in `_tabs.chats.tsx`). Release A applied 15 exact replacements
across 5 route files.

## R2 — Screenshot overlays (VERIFIED)

The blue rectangle and blue `button`/`div` badges in the owner screenshots are
the Lovable editor element-selection overlay. App CSS uses emerald
`--primary` (`src/styles.css:141,158`); `PositionPicker.tsx:80-82` selects with
`border-primary bg-primary/10`. No blue ring/border/outline exists near the
picker. Therefore removing the panel is a source change; the overlay itself
needs no code change.

## R3 — Compass code and browser constraints (VERIFIED)

`PremiumSessionMap.tsx:1544-1845` owns the Qibla card:
`enableCompass` (`:844-890`) calls `orientation.requestPermission()` (`:863`) and
registers `deviceorientation`; `qiblaFromGps` (`:929`); GPS accuracy tiers
(`:1752-1798`); `Approximate` badge (`:1611`); `Use my location` (`:1719`);
mosque error + Retry (`:1572-1587`); Leaflet map (`:1168-1177`).
`QiblaCompass.tsx:10` defines `idle | live | denied | unsupported`;
`src/lib/qibla.ts` holds bearing math.

Browser constraint: iOS Safari requires a user gesture for
`DeviceOrientationEvent.requestPermission()`; Android/Chrome may allow it
without one. Automatic *bearing* needs only coordinates — no sensor — so the
24/7 requirement is satisfiable without weakening spec 028's explicit-activation
rule. The live rotating dial keeps ONE tap. `navigator.vibrate` is absent on iOS;
the existing `src/lib/haptics.ts` already gates on `haptic_enabled` and cooldown
and degrades gracefully.

**Decision**: two modes — always-on bearing + markers (automatic), one-tap live
dial (explicit). Never claim the dial is automatic on iOS.

## R4 — Duplicate-looking cards are distinct mounts (VERIFIED)

`sessions.$sessionId.tsx` mounts `WeatherCompanion :1995`,
`PrayerAwareCallout :2006`, `PlayerPrayerCard :2012`,
`SessionPrayerWindowPills :2021`, `PremiumSessionMap :2034`,
`PrayerContextPanel :2190` (host-only). Each has its own fetch and Retry, which
is why the screenshots show three "unavailable" messages. There is no literal
double mount. Consolidation must preserve `isHost`/`isJoinedPlayer` gates and the
029 T022 prayer-pill role guard.

## R5 — Creation map is Leaflet, not Mapbox-native (VERIFIED)

`VenueLiveMapCard.tsx:205` dynamically imports `leaflet`; `tile-provider.ts:52-54`
uses `VITE_LOVABLE_CONNECTOR_MAPBOX_PUBLIC_TOKEN` only when it starts with `pk.`,
otherwise CARTO dark. A `pk.*` token exists in the repo `.env` (public token;
never copied into reports). `geocode.server.ts` and
`map-directions.functions.ts` already provide reverse geocoding/directions via
the Lovable connector gateway. `canAdvance(0)` requires `lat`+`lng`
(`sessions.new.tsx:450,503`). No TODO/FIXME in the wizard.

**Decision**: reuse Leaflet + Mapbox tiles + existing geocode helper; no new
dependency. Whether the `pk.` token reaches the Lovable build is ASSUMED until
Phase D network inspection; `carto-dark` fallback is the mitigation.

## R6 — Performance shape (VERIFIED)

`_tabs.sessions.tsx`: 3 queries (staleTime 30k/30k/60k), virtualizer, 2 realtime
channels. `sessions.$sessionId.tsx`: **8** useQuery at
`:403,463,504,656,738,763,784,795`, all without `staleTime`/`gcTime`/
`placeholderData`; realtime `:725` + mypay `:860`; Leaflet `PremiumSessionMap`
mounted `:2034` whenever lat/lng exist. No per-row N+1 query. Utilities:
`src/lib/perf.ts`, `query-client.ts`, `leaflet-resize.ts`,
`use-session-detail-realtime.ts`.

**Decision**: conservative staleTime 15–60s, `keepPreviousData`, coalesced
invalidation, `React.lazy` + IntersectionObserver for the map.

## R7 — Backlog state (VERIFIED)

384 `- [ ]` rows across 32 `specs/*/tasks.md`; generated ledger says 364
(stale). `.specify/feature.json` pointed at 027 (stale, now repointed to 030).
Specs 023–027 have zero open Phase B rows per bus FINAL. 028 has 25 open rows
(14 "Phase R continuation", 11 "Two-release continuation"); 029 has 1 (T014).
Legacy 022=158, 004=55, 006=30, 012=19 are Phase C/D or owner-gated.

**Decision**: R0 verify-before-build: tick only rows with BOTH a real commit SHA
(`git log --all --grep/-S`) AND a green focused test. Everything else stays open
with a reason in `R0_AUDIT.md`.

## R8 — Deployed SHA (VERIFIED)

`https://ilwirsports.app/version.json` returns `build: "unknown"` by design —
Lovable regenerates it in a sandbox with no git metadata. SHA binding must use
GitHub main SHA + Lovable `latest_commit_sha` + `deployment_id`. WebFetch caches
15 minutes; cache-bust when needed.

## R9 — Pre-existing baseline defect (VERIFIED)

`022-se-sessions-filter-perf.test.tsx` asserts `deriveMapMarkers` is used by
`_tabs.sessions.tsx`; the string is absent in every worktree and the test fails
identically (1 failed / 22 passed) on the pristine published tree. Not caused by
Release A. Carried into Phase B PERF as a genuine gap.

## Open / UNKNOWN

- QA inbox + interactive Google/Apple consent for T014.
- Real iOS DeviceOrientation device proof.
- Deployed Overpass/mosque provider behaviour.
- Whether a cancelled-but-unexpired Elite should outrank an active Pro on the
  profile (owner product decision from the QA run).
