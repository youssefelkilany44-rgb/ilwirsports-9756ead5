# Spec 026 — Owner requests 2026-10-28

Inputs: `OWNER_INPUT.md`, `PRD.md`, `PIP.md`. Decisions: `docs/agentic/OWNER_DECISIONS_2026-10-26.md` §F.
Severity: C critical / H high / M medium. Source column points to PRD section or owner decision.

## Functional requirements

| FR | Requirement | Sev | Source |
|---|---|---|---|
| FR-001 | A signed-in player who has NOT joined a session can tap an open lineup circle and land in the pick-and-join confirmation (`PickSpotSheet` join mode), free or paid, with the existing join refusals handled. | H | O2, F5 |
| FR-010 | When `clubs_may_create_leagues` is OFF (no row = OFF), club admins see neither "Launch a league" nor "Run a tournament" on the club page; ILWIR staff (admin/staff role) still see both. | H | PRD §1.1, F3 |
| FR-011 | `/leagues/new` and `/tournaments/new` refuse a club-scoped create server-side when the toggle is OFF and the actor is not ILWIR staff (leagues already refuse via LG-2 grant; tournaments must match). | H | F3 |
| FR-012 | The club history section reads `club_honours` without error for anon and authenticated viewers; empty shows the empty state. | H | PRD §1.2 (fixed live) |
| FR-013 | The club page explains club → team → league: a club creates a team; the team enters an ILWIR league ("Enter a league"). 7 locales. | M | O10 |
| FR-020 | Map tiles come from one provider module: Mapbox (dark style) when `VITE_LOVABLE_CONNECTOR_MAPBOX_PUBLIC_TOKEN` is present and tiles load; otherwise a premium dark OSM-based style (CARTO Dark Matter), with correct attribution. A tile-error burst switches to the fallback at runtime. | H | F4 |
| FR-021 | All three maps (`sessions.map.tsx`, `PremiumSessionMap`, `VenueLiveMapCard`) use FR-020. | H | F4 |
| FR-022 | Session pins are branded (sport glyph, emerald/gold, ≥ 44 px hit area), clustered with styled cluster bubbles, and have a selected state. | H | PRD §1.3 |
| FR-023 | Filter chips and labels meet WCAG AA contrast on the map; the nearby-sessions sheet shows real sessions or the honest empty state. | H | PRD §1.3 |
| FR-024 | The viewer's live location shows as a pulsing dot with an accuracy ring (client-only, never sent to the server for this feature); permission prompt/denied/unavailable states are explicit. | H | F4 |
| FR-025 | "Directions" on a session/venue returns a route from the viewer's location via Mapbox Directions (server, connector gateway); if unavailable, the app draws no fake route and offers Google Maps/Waze links. | H | F4 |
| FR-026 | The route line animates in (draw-on) with a moving ETA chip; `prefers-reduced-motion` shows it static. | M | F4 |
| FR-030 | Every unbuilt Ask ILWIR item from spec 021 PRD 11/PIP 11 is listed in tasks and built (walkthrough guides surfaced, companion/connect/voice/walkthrough flags honoured, grounded actions). | H | O12, C1 |
| FR-031 | Ask ILWIR message list never hides messages: dedicated scroll container, auto-scroll to newest on send/receive, "new messages" pill when scrolled up, sticky composer, chips collapse into a single scroll row after the first message. | C | PRD §1.4 |
| FR-032 | Typing indicator while a reply is pending; per-message timestamps (locale-formatted, MYT). | M | O12 |
| FR-033 | Voice picker shows a curated default per locale (max 5 options) plus "More voices" with search; choice persists; honest message when speech synthesis is unsupported. | H | PRD §1.4 |
| FR-034 | Unknown or small-talk input gets a warm, grounded reply plus 3 suggestion chips, via the existing ask pipeline (Lovable AI gateway where already used); never "I don't have an answer" alone. | H | PRD §1.4 |
| FR-035 | All new Ask ILWIR copy exists in the 7 app locales; RTL correct for ar/ur. | M | i18n rule |
| FR-040 | Staff-only server function returns: signups today/2 d/7 d; distinct users with `client_errors` in 2 d/7 d (with admin links); visitors/active users from `analytics_events` if rows exist in 7 d else `not_tracked`; counts of items needing action (pending club join requests, open reports, payment checks). No contact data. | H | O13 |
| FR-041 | The staff-lens Home diagnostics panel renders FR-040 with loading/empty/error states and links to admin tabs. | H | O13 |
| FR-042 | A sweep test lists every `/admin/*` route file and asserts each has an error component or error state (no white screen). | M | O14 |
| FR-050 | Per-user WhatsApp opt-in (default OFF) with timestamp; settable in Settings; requires a verified phone. | H | F1 |
| FR-051 | A WhatsApp send adapter (connector gateway) behind flag `whatsapp_review_links` (default OFF); no send when the flag is OFF, the connector env is absent, or the monthly cap is reached. | H | F1, F7 |
| FR-052 | When a session's review window opens, each joined participant who opted in (and is under cap) gets the `session_review_request` template with their review link; everyone else keeps the existing push + email. Idempotent per (session, user). | H | F1 |
| FR-053 | A receiver route accepts forwarded delivery statuses/inbound messages, stores minimal status in `whatsapp_message_log` (no raw payloads, no phone numbers in logs), 90-day prune. | M | F7 |
| FR-054 | Host one-tap WhatsApp share card for the review link (free; uses existing share pattern). | M | O7 |
| FR-060 | Settings → Connected accounts shows assistant connection health (connected / expired / never) with reconnect steps; documented OAuth/session lifetime facts. | H | O15 |
| FR-061 | Every `store-*` MCP tool returns structured `[code] message — hint` errors (via `_safe-store-error.ts`). | H | O16 |
| FR-062 | Product photos can be attached/replaced through MCP (`store_manage_product_media` / `attach_product_media_with_confirmation`), rehosted as WebP per the media standard. | H | O16 |
| FR-063 | `docs/agentic/bus/MCP_D9_SMOKE.md` lists every MCP tool with one smoke call and expected result for Phase D lane D9. | M | O15 |
| FR-070 | Store click-path audit: every button/link on store routes (store, product, bag, checkout, success, orders, library, rewards, wishlist) has a working handler and honest states; each finding becomes a fix task. | C | O17 |

## Out of scope
See PRD §4 and `IDEAS.md`.
