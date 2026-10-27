# Plan — spec 026

## Architecture (reuse first)
- **N0 lineup**: `SessionLineupBlock` computes `pickable = canPick && member && !mySpot`. Add a second path: a signed-in
  member with no participant row (`canJoin` from the page's existing participation state, passed as a new optional
  prop `canJoinAndPick`) tapping "+" calls `onPick(teamIndex, slot)`, which the page already routes to
  `PickSpotSheet` in `join` mode. No change to `sessions.$sessionId.tsx` beyond passing the prop — that file is
  owned by SB-G/SB-H, so the prop wiring is a 1-line coordinated edit done by the coordinator at integration.
- **N1 clubs**: in `Competitions.tsx` read `useFeatureFlag("clubs_may_create_leagues").enabled` and staff status
  (`useStaffPermissions` or `useIsAdmin` — pick the one that encodes ILWIR staff/admin, not club roles). Show CTAs
  only if `isAdmin && (flagOn || isIlwirStaff)`. Server: `tournaments.new.tsx` loader/server fn mirrors LG-2's
  `LeagueCreateGrant` rule for club-scoped creates (`src/lib/leagues/club-league-create.ts` pattern).
- **N2 map**: new `src/lib/map/tile-provider.ts` → `{ url, attribution, maxZoom, id: "mapbox"|"carto-dark" }`;
  Mapbox raster tiles: `https://api.mapbox.com/styles/v1/mapbox/dark-v11/tiles/512/{z}/{x}/{y}@2x?access_token=<pk>`
  with `tileSize 512, zoomOffset -1` in Leaflet (no new dependency). Fallback CARTO
  `https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png`. Runtime fallback: count `tileerror` events; > 6
  in 5 s → swap layer. Pins: `L.divIcon` with brand CSS; markercluster `iconCreateFunction` styled. Live location:
  `navigator.geolocation.watchPosition` in a hook `src/lib/map/use-live-location.ts` (states idle/prompt/granted/
  denied/unavailable). Directions: `src/lib/map-directions.functions.ts` server fn calling
  `connector-gateway.lovable.dev/mapbox/directions/v5/mapbox/{profile}/{lng,lat;lng,lat}?geometries=geojson&overview=full`
  with the same headers as `geocode.server.ts`; returns `{ok, coords, durationS, distanceM}` or `{ok:false, code}`.
  Animation: polyline SVG path `stroke-dasharray/dashoffset` transition under `motion-safe`.
- **N3 Ask ILWIR**: split `FloatingAskPill.tsx` (1,261 lines) only where needed: extract `AskMessageList.tsx`
  (scroll container + auto-scroll + new-messages pill), `AskVoicePicker.tsx` (curated list from
  `src/lib/ask-ilwir/voice-locale.ts`), `AskTypingIndicator.tsx`. Fallback answers stay in the existing server
  registry (`src/lib/ask-ilwir/registry.server.ts`): add a small-talk intent + suggestion chips. Guides: surface
  `walkthrough-guides.ts` as cards. Read PRD 11/PIP 11 first and list leftovers as T03x sub-rows.
- **N4 staff pulse**: `src/lib/staff-pulse.functions.ts` (createServerFn GET, `requireSupabaseAuth`, staff check via
  `has_role`, service-role counts with `head: true, count: "exact"`), each section independent with its own error.
- **N5 WhatsApp**: `src/lib/whatsapp/adapter.server.ts` (interface `sendTemplate({to, template, params})`),
  `gateway.server.ts` (Lovable connector call; env names discovered after linking; returns `not_configured` until
  then), `policy.server.ts` (flag + opt-in + cap = 950/month default via `system_settings` or env), hook call from
  `src/lib/session-review/reminders.server.ts` (one call site), receiver `src/routes/api/public/whatsapp/webhook.ts`.
  Migration `20261028100000_whatsapp_opt_in_and_log.sql`.
- **N6 MCP**: health from `getMyAssistantStatus` (`src/lib/mcp-connection.functions.ts`) + `assistant-status.ts`;
  error contract enforced by a static test over `src/lib/mcp/tools/store-*.ts`.
- **N7 store audit**: use the `click-path-audit` method; findings → tasks T071+.

## Constraints
No new npm dependencies (Leaflet already present). No local builds. Never touch `session_participants` schema.
HitPay sandbox. RLS least privilege. `sessions.$sessionId.tsx`: coordinator-only 1-line wiring for N0.

## Lane table
See `PIP.md` § Lanes (authoritative file ownership).
