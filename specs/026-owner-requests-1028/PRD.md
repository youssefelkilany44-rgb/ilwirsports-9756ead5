# PRD — spec 026 "Owner requests 2026-10-28"

Status: Phase 0 complete (2026-10-28). Evidence tags: **VERIFIED** (source) / **ASSUMED** / **UNKNOWN**.

## 1. Problem and why now
The owner wants to book a real session tomorrow and is four months into launch hardening. His screenshots of
2026-10-28 show five visible defects or gaps and one missing automation:
1. Club page offers "Launch a league / Run a tournament" although the admin policy toggle is OFF. **VERIFIED**
   (`src/components/clubs/detail/Competitions.tsx:144-211` never reads `clubs_may_create_leagues`; live
   `feature_flags` has no row for it = OFF).
2. Club page "Club history & honours" shows "Couldn't load this section". **VERIFIED + FIXED LIVE 2026-10-28**
   (table had an RLS policy but no GRANT; migration `20261028090100` applied).
3. Discovery map is washed-out and low-contrast. **VERIFIED** (`src/routes/sessions.map.tsx`, Leaflet + plain OSM tiles).
4. Ask ILWIR messages collapse under the tab chips; the voice dropdown dumps every OS voice; small talk dead-ends.
   **VERIFIED** (screenshots; `src/components/ask-ilwir/FloatingAskPill.tsx`).
5. Staff home diagnostics show only carousel probes; no signups, error-hit users, visitors or pending actions.
   **VERIFIED** (`src/components/home/HomeFeedDiagnosticsPanel.tsx`; data exists: `client_errors`,
   `analytics_events` tables in `src/integrations/supabase/types.ts`).
6. MCP connector "callback error". **VERIFIED client-side**: one URL lacked `redirect_uri` (400 from Supabase OAuth);
   the other redirected to the agent's local listener `127.0.0.1:55825` after it had closed.
7. No WhatsApp review link after a session ends. **VERIFIED** (no WhatsApp receiver route exists; review reminder
   pipeline exists in `src/lib/session-review/`).

## 2. Users
Player (guest, signed-in free, Plus/Pro/Elite), host, club admin/captain, ILWIR staff/admin, store manager,
AI-assistant user (MCP). Malaysia first (MYT, +60), 375 px mobile first, 7 locales, RTL for `ar`/`ur`.

## 3. Goals (measurable)
- G1 Zero visible errors on the club page for every role (state = ready / empty / restricted, never failed when data is fine).
- G2 Club league/tournament CTAs obey the policy toggle 100% (client + server).
- G3 Map: WCAG AA contrast for chips/labels; pins legible at 375 px; live location + session pin + route in ≤ 2 taps.
- G4 Ask ILWIR: no message is ever hidden; last message always visible after send; voice picker ≤ 5 default options.
- G5 Staff pulse shows real numbers or an explicit "not tracked"; 0 invented values.
- G6 WhatsApp review link reaches opted-in joined players within 15 min of session end, Meta spend ≤ monthly cap.
- G7 MCP: every store tool returns `[code] message — hint` on failure; reconnect guidance visible when a token lapses.

## 4. Non-goals
WhatsApp group bots (Meta caps groups at 8), RSVP bot, kit pre-order, MVP voucher, pitchside drinks, team-kit invoice
(parked in `IDEAS.md`); HitPay live switch; changing XP or attendance truth.

## 5. Journeys (states: empty / loading / error / restricted / success)
- **J1 Club admin, toggle OFF**: club page → no "Launch a league"/"Run a tournament" → sees "Enter a league" (join an
  ILWIR league with a club team) → create team → enter league. Staff viewer still sees both CTAs.
- **J2 Player on the map**: Sessions → Map → dark premium map, own live dot (with accuracy ring) + session pins →
  tap pin → bottom sheet (title, time, spots, distance) → "Directions" → animated route line + ETA chip → "Open in
  Google Maps/Waze". Permission denied → city-centred map + "Enable location" CTA. Mapbox down → OSM premium tiles.
- **J3 Ask ILWIR**: open → chips row (collapses after first message) → send many messages → list scrolls, newest
  visible, typing indicator, timestamps → voice: curated default per locale + "More voices" search → small talk gets a
  warm grounded reply and suggestions, never a dead end → guides open step-by-step walkthroughs.
- **J4 Staff pulse**: Home with staff lens → "Today" card (signups today / 2 d / 7 d), "Users who hit errors" (2 d /
  7 d, link to admin user), "Visitors" (if `analytics_events` is populated; else "not tracked"), "Needs action"
  (join requests, reports, payment checks) → each links to the admin tab.
- **J5 Session ends**: review window opens → for each joined player: opted into WhatsApp and under cap → WhatsApp
  template with review link; otherwise push + email (existing pipeline). Host also gets a one-tap WhatsApp share card.
- **J6 MCP user**: connects ChatGPT/Claude → status "Connected" in Settings → token expired → status "Reconnect"
  with steps → store tools (list/draft/media/publish) all succeed or return structured errors; photos can be attached.

## 6. Features (MoSCoW)
Must: N1 club gates, N2 map (provider switch, pins, live location, directions, animated route), N3 chat layout +
voice picker + fallback reply + guides, N4 staff pulse, N5 WhatsApp code (flag off until linked), N6 MCP error
contract + photo attach verification + reconnect guidance. Should: club→team→league explainer, admin tab sweep.
Could: route alternatives (walk/drive). Won't: anything in `IDEAS.md`.

## 7. UX direction
Premium dark (obsidian/emerald/gold tokens already in `src/styles.css`), contrast ≥ 4.5:1 text, 44 px targets,
`motion-safe:` animations, `prefers-reduced-motion` → static route. References: Airbnb/Strava/Playtomic maps
(dark base, bold branded pins, bottom sheet), WhatsApp/iMessage chat (bubble rhythm, sticky composer).

## 8. Data, integrations, privacy, money
- Mapbox via Lovable connector: public token `VITE_LOVABLE_CONNECTOR_MAPBOX_PUBLIC_TOKEN` (browser tiles, may be
  absent → fallback), secret calls through `https://connector-gateway.lovable.dev/mapbox` with `LOVABLE_API_KEY` +
  `MAPBOX_API_KEY` (pattern in `src/lib/geocode.server.ts`). **VERIFIED** (Lovable docs, code).
- WhatsApp via Lovable connector (Meta bills; templates required outside 24 h; opt-in required). Gateway request
  shape **UNKNOWN** until linked → adapter interface + flag.
- Location: never stored server-side for the live dot; computed client-side only.
- PII: no phone numbers in logs; staff pulse shows counts and user links, not contact data.
- Money: no change. WhatsApp spend capped (G6).

## 9. Risks and open questions
- R1 Mapbox public token not configured → fallback must look premium on its own (CARTO dark). Owner may ask the
  Lovable bot Mapbox questions (allowed) to confirm.
- R2 WhatsApp gateway API unknown → build behind adapter; owner links connector; Meta template approval time.
- R3 `analytics_events` may be sparse → "not tracked" state.
- Open (owner-gated): link WhatsApp connector; approve template; confirm Mapbox public token presence.
