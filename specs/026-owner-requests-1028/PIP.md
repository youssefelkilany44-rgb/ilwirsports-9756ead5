# PIP — spec 026 project implementation plan

## Milestones (dependency order; owner priority sessions → store → leagues → rest)
1. **M0 sessions-bookable** (P0): lineup tap-to-pick for not-yet-joined players (T001), map lane N2 (T020–T027).
2. **M1 store-clean** (P1): store click-path audit + fixes (T070–T072), MCP store error contract + photo attach (T062–T063).
3. **M2 clubs** (P3 but small): CTA gate (T010–T011), explainer (T013).
4. **M3 companion** (P3): Ask ILWIR live chat + guides (T030–T037).
5. **M4 staff pulse** (P3): T040–T043.
6. **M5 WhatsApp-ready** (P3, code only): T050–T056; T057 owner-gated.
7. **M6 MCP 24/7** (P3): T060–T061, T064.

## Lanes (disjoint file ownership — parallel-safe)
| Lane | Owns | Size |
|---|---|---|
| N0 | `src/components/lineup/SessionLineupBlock.tsx`, its test | S |
| N1 | `src/components/clubs/detail/Competitions.tsx`, `src/routes/tournaments.new.tsx` (server gate only), new test files, `src/lib/i18n/domains/clubs*.ts` | S |
| N2 | `src/lib/map/*` (new), `src/routes/sessions.map.tsx`, `src/components/sessions/PremiumSessionMap.tsx`, `src/components/sessions/VenueLiveMapCard.tsx`, `src/lib/map-directions.functions.ts` (new), map CSS in `src/styles.css` (append-only block), tests | L |
| N3 | `src/components/ask-ilwir/*`, `src/lib/ask-ilwir/*` (excluding registry contract changes without test), `src/lib/i18n/domains/ask*.ts`, tests | L |
| N4 | `src/components/home/HomeFeedDiagnosticsPanel.tsx`, `src/lib/staff-pulse.functions.ts` (new), tests | M |
| N5 | `src/lib/whatsapp/*` (new), `src/routes/api/public/whatsapp/*` (new), `src/lib/session-review/reminders.server.ts` (single hook call), settings opt-in UI file, migration `20261028100000_whatsapp_opt_in_and_log.sql`, tests | L |
| N6 | `src/lib/mcp/tools/store-*.ts` error wrapping only, `src/lib/mcp/tools/store-manage-product-media.ts`, `src/routes/settings.account.connections.tsx`, `src/lib/assistant-status.ts`, tests, `docs/agentic/bus/MCP_D9_SMOKE.md` | M |
| N7 | store route files found by T070 (one fix task per finding; serialize on shared files) | M |

`src/routes/sessions.$sessionId.tsx` is touched by **no** spec-026 lane (SB-G/SB-H own it). Never two lanes there.

## Migrations (pre-assigned timestamps)
- `20261028090000` mirror drizzle lineup grant — **APPLIED** 2026-10-28.
- `20261028090100` club_honours read grants — **APPLIED** 2026-10-28.
- `20261028100000_whatsapp_opt_in_and_log.sql` (N5) — new: `whatsapp_preferences` (user_id PK, opted_in,
  opted_in_at; RLS owner read/write) and `whatsapp_message_log` (service-role only, 90-day prune function, no raw
  payloads). Coordinator applies via the lock-timeout method after review.

## Test strategy
Phase B: one focused vitest file per task (named in tasks.md) + one negative control. No builds, no full suite.
Phase C: tsc once, review-diff, guardrail, session-core-contract. Phase D: live 375 px journeys J1–J6.

## Risk → mitigation → rollback
- Map provider fails → `tileProvider()` returns OSM premium; rollback = provider flag.
- WhatsApp misfire/cost → flag `whatsapp_review_links` OFF by default + cap; rollback = flag OFF.
- Chat layout regressions → existing `src/test/*ask*` suites must stay green.

## Phase D acceptance draft (per journey)
J1 toggle OFF/ON × club admin/staff (4 screenshots). J2 permission granted/denied, Mapbox/OSM, route animate,
reduced motion. J3 20 messages, voice picker, small talk, guide open, ar RTL. J4 numbers match SQL counts.
J5 flag OFF → no WhatsApp send; flag ON in sandbox number → template send logged. J6 expired token → Reconnect copy;
`store_manage_product_media` attach succeeds; a forced failure returns `[code] message — hint`.
