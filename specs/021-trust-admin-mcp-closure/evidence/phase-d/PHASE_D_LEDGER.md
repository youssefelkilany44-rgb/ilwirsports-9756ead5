# Phase D — single defect ledger (source of truth, 2026-10-21)

This ledger supersedes the defect lists in these files:
- `phase-d-status.md`;
- `PHASE_D_ALL_RESULTS.md`;
- `PHASE_D_FINAL_REPORT.md` §4;
- the per-lane tables.

Those files stay as history. When this ledger and another file disagree, **this ledger wins**.

**ID collisions resolved:**
- `D11-F1` was used twice. It is now **D11-F1a** (`/leagues` CLS 0.222, in `d11-perf-a11y-seo.md`) and **D11-F1b**
  (`/sessions` INP p98 1 232 ms, in `phase-d-lanes-pass2.md`).
- `D9-F2` was used twice. It is now **D9-F2a** (`feed_preview_diff` fails on packaged products, same root as D3-F6,
  in `d9-mcp-connector.md`) and **D9-F2b** (`/.lovable/oauth/consent` logs a `beforeLoad` console error, in
  `phase-d-lanes-pass2.md`).
- The D10 count is **5 open** (F1–F5, in `d10-security-rls.md` §summary). FINAL §1 said "1 open", which was wrong.

**State vocabulary:**
- `OPEN`;
- `FIXED-UNDEPLOYED`: in commit `e74ec359d` on `fix/017-launch-blockers`, not yet published;
- `CLOSED-LIVE`;
- `OWNER`;
- `WITHDRAWN`.

**Severity:** P0 = money or customer-visible error · P1 = a broken journey · P2 = quality or partial exposure ·
P3 = polish.

| ID | P | Defect | State | Spec 022 task group |
|---|---|---|---|---|
| D4-F1 | P1 | `clubs.verified` missing, `/admin/clubs` failed | CLOSED-LIVE (migration applied) | A0 re-verify |
| D3-F4 | P1 | `refunded` reachable through the fulfilment mutation | FIXED-UNDEPLOYED | A0 |
| D3-F6 | P1 | feed diff keyed on the composite `<uuid>:<pkg>` id | FIXED-UNDEPLOYED | A0 |
| D9-F2a | P2 | MCP `feed_preview_diff` fails on packaged products | FIXED-UNDEPLOYED (with D3-F6) | A0 |
| D4-F2 | P1 | 7 `/admin/notifications*` routes die on "reading 'rest'" (detached `supabase.rpc`) | FIXED-UNDEPLOYED | A0 |
| D8-F1 | P1 | worship analytics emitted (303 rows); `distance_m` sent | data purged (0 left); code FIXED-UNDEPLOYED | A0 |
| D8-F2 | P2 | `/profile` labels a cancelled Elite plan "Active" | FIXED-UNDEPLOYED | A0 |
| D12-F1 | P1 | admin audit page queried non-existent `mcp_tool_calls` columns | FIXED-UNDEPLOYED | A0 |
| P0-1/3/4 | P0 | `queryCache.onError` logs locally handled errors as incidents | FIXED-UNDEPLOYED | A0 |
| P0-7 | P0 | realtime flaps written to `client_errors` | FIXED-UNDEPLOYED | A0 |
| D6-F1 | P1 | zero flex fixtures, so the flex match flow is unreachable; readiness READY on an empty season | readiness fix FIXED-UNDEPLOYED; fixture flow OPEN | A1 |
| D11-F1b | P1 | `/sessions` INP p98 1 232 ms | OPEN | A1 |
| D2-F1 | P2 | ILWIR10 promo not redeemable below Level 6 (check the rule; may be by design) | OPEN | A3 |
| D2-F2 | P2 | `orders.member_discount_pct` always 0 | OPEN | A3 |
| D3-F1 | P2 | publish replay has no idempotency guard | OPEN | A3 |
| D3-F2 | P2 | package slot collision returns a generic error | OPEN | A3 |
| D3-F3 | P2 | omitting `package_id` unlinks all variants | OPEN | A3 |
| D3-F5 | P2 | store_manager hits the error boundary instead of a denial notice | OPEN | A3 |
| D3-F8 | P2 | 12 sandbox orders with paid totals and no items | OPEN (data + guard) | A3 |
| D4-F4 | P2 | admin gating inconsistent for store_manager | OPEN | A3 |
| D5-F2 | P2 | scaffold copy ("SOURCE PENDING", "DO NEXT — Audit this surface") visible on `/sessions/<id>/info` and `/recap` | OPEN | A3 |
| D10-F1 | P2 | anon reads store AOV and GWP threshold via SECURITY DEFINER RPCs | OPEN | A3 |
| D10-F2 | P2 | anon can probe `has_role` for any user id | OPEN | A3 |
| D10-F3 | P2 | anon reads any user's membership tier | OPEN | A3 |
| D11-F1a | P2 | `/leagues` CLS 0.222 | OPEN | A3 |
| D11-F2 | P2 | `/` LCP 2 666 ms | OPEN | A3 |
| D11-F3 | P2 | `/sessions` aria-required-children | OPEN | A3 |
| D11-F4 | P2 | session map markers unnamed; tap targets under 44 px | OPEN | A3 |
| D11-F7 | P2 | public session page is `noindex,follow` | OPEN (product decision: indexable public sessions?) | A3 |
| D11-F8 | P2 | 8 QA sessions indexable in `sitemap-sessions.xml` | OWNER (archive) | Owner |
| D11-F9 | P2 | deleting a product leaves its article published | OPEN | B2 |
| D3-F7 | P3 | preview-order empty state logged as an error | OPEN | A4 |
| D4-F3 | P3 | `/admin/import-audit` two 400s | OPEN | A4 |
| D5-F1 | P3 | a private session's host gets a dead `/join` link | OPEN | A4 |
| D5-F3 | P3 | "Account changed while loading sessions" race | OPEN | A4 |
| D8-F3 | P3 | `nearest_mosque_retry` emitted without its required `attempt` prop | OPEN | A4 |
| D9-F1 | P3 | MCP error hints inconsistent | OPEN | A4 |
| D9-F2b | P3 | consent page console error from `beforeLoad` | OPEN | A4 |
| D10-F4 | P3 | security comments ship in the client bundle | OPEN | A4 |
| D10-F5 | P3 | `session_participants` exposes `reference_id`, `last_payment_id`, moderation fields | OPEN | A4 |
| D11-F5 | P3 | label-content-name mismatch site-wide | OPEN | A4 |
| D11-F6 | P3 | `/` heading order | OPEN | A4 |
| D13-F1 | — | "sign-out missing" | WITHDRAWN (it is at the bottom of `/profile`) | — |
| P0 #5 | P0 | refunds have no status precondition and no ceiling (refund ≤ paid) | OWNER decision, then A3 | Owner + A3 |
| P0 #6 | P0 | HitPay sandbox salt present? | OWNER check | Owner |
| P0 #7a | P0 | duplicate active membership rows; one row active past `period_end` | picker test exists (`021-7a`); expiry job + cleanup OPEN | A6 |
| P0 #7b | P0 | test credentials scattered; qa-admin password weak | repo scrubbed 2026-10-21 (history rebuilt, `outputs/` ignored); OWNER rotates the password | Owner |
| OD-2 | P1 | QA digital fixtures publicly visible | OWNER (archive) | Owner |
| P0 #23 | — | HitPay live flip | OWNER-gated, spec 022 track H | H |

## Journeys still not proven live

| Lane | What is missing |
|---|---|
| D5 | paid join via DuitNow QR; host payment decision; refund on a paid seat; waitlist promotion; leave/removal; QR check-in scan |
| D6 | the whole flex match flow (blocked by D6-F1) |
| D7 | fixture creation, team sheet, result via the organizer console (12 FR-047 rows) |
| D8 | membership purchase in HitPay sandbox |
| D9 | OAuth consent with a real test client, then a 75-minute soak (needs the owner to approve the client) |
| D12 | TestSprite suite on the live URL, then speckit-converge |
| D13 | the owner ✍ steps (sign-up submit, OTP, reset round trip, sign-out everywhere, two devices, phone verify) |
