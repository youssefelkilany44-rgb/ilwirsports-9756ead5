# Phase D — consolidated status (spec 021)

Date: 2026-10-21. Live `https://ilwirsports.app`, deployed build `556481d6`, branch
`fix/017-launch-blockers`. Every claim below is backed by a lane file in this directory.

## Verdict: **Phase D is NOT finished.** 7 lanes complete, 4 partial, 5 P1 defects open.

The phase exit rule (`PHASE_D_PROMPT.md` §606) is: *"Phase D exits only when D1–D8 are
DEPLOYED_BROWSER_PROVEN, D10 has 0 findings, the error-log diff is 0 …"*. None of those three is met:
D5/D6/D7/D8 are not fully flow-proven, D10 has five findings, and the error diff has 27 attributable
groups.

---

## Lane status

| Lane | Status | Evidence file | Commits |
| --- | --- | --- | --- |
| D0 preflight / accounts | **complete** | `entry-gate-and-accounts.md` | earlier |
| D1 attack pass / journeys | **complete** | `d1-live-checks.md` | earlier |
| D2 store buyer | **complete** | `d2-store-buyer.md` | `1c81d08f1` |
| D3 store admin | **complete** | `d3-store-admin.md` | `8de7230c9` |
| D4 admin routes (130) | **complete** | `d4-admin-routes.md` + `admin-routes.csv` | `9ee5db170` |
| D5 sessions | **partial** — lifecycle proven, paid/waitlist/leave/scan not | `d5-sessions.md` | `d4b727c58` |
| D6 Flex league | **render-only** — no match flow run | `d678-flex-leagues-clubs-deen.md` | `daf1b4bbe` |
| D7 Team league | **render-only** — console gated, no organizer flow | same | `daf1b4bbe` |
| D8 clubs / Deen / profile / membership | **partial** — surfaces proven, 1 P1 data finding | same | `daf1b4bbe` |
| D9 MCP connector | **partial** — errors proven, OAuth blocked on owner | `d9-mcp-connector.md` | `a46e8c82d` |
| D10 security & RLS | **complete** — with 5 findings | `d10-security-rls.md` | `9ee5db170` |
| D11 perf / a11y / SEO | **complete** — INP unmeasured | `d11-perf-a11y-seo.md` | `15ba8ccf2` |
| D12 regression lock | **partial** — diff done, TestSprite/converge not run | `d12-regression-lock.md` | `dc15860ab` |
| D13 auth | **partial** — core flows proven, owner ✍ steps outstanding | `d13-auth.md` | `ca2d359fe` |

## Open P1 defects (5)

| ID | Summary | Fix |
| --- | --- | --- |
| **D3-F4** | `refunded` is reachable through `store_update_order_status` / `updateOrderStatusCore`, bypassing the refund workflow (no provider refund, no commission reversal, no restock) and it is terminal | refuse `refunded` in the fulfilment mutation |
| **D3-F6** | Feed diff resolves the storefront by the composite `itemGroupId`, so every packaged product reads "Product no longer live" and no mismatch is ever computed; the MCP `feed_preview_diff` fails `read_failed` | split the id (HEAD fixed only the MCP side) |
| **D4-F1** | `/admin/clubs` is dead: `column clubs.verified does not exist`; the migration exists in the repo but was **never applied** | apply `20260904030500_clubs_verified_and_audit.sql` |
| **D4-F2** | all seven `/admin/notifications*` routes fail with `Cannot read properties of undefined (reading 'rest')` across five distinct server functions | fix the notifications server functions |
| **D8-F1** | 303 worship-related analytics events exist (user-linked, `distance_m` to the nearest mosque) against an explicit "zero worship analytics" requirement | stop emitting, delete rows |

## Open P2/P3 defects (21)

D3-F1 publish replay has no idempotency guard · D3-F2 generic package failure copy · D3-F3 omitting
`package_id` unlinks every variant · D3-F5 store_manager gets an error boundary instead of the denial
notice · D3-F7 preview-order empty state logged as an error · D3-F8 12 sandbox orders hold paid totals
with no line items · D4-F3 `/admin/import-audit` 400s · D4-F4 admin gating inconsistent (crash / shell /
404) · D5-F1 private session hands out a dead `/join` link · D9-F1 inconsistent error hints ·
D10-F1 anon reads store AOV · D10-F2 anon enumerates admins · D10-F3 anon reads any membership tier ·
D10-F4 security comments ship in the bundle · D10-F5 participant rows over-expose booking metadata ·
D11-F1 `/leagues` CLS 0.222 · D11-F2 `/` LCP 2666 ms · D11-F3 `/sessions` ARIA list children ·
D11-F4 map markers unnamed · D11-F5 label/content mismatch · D11-F7 public session `noindex` ·
D11-F8 8 QA sessions sitemapped · D11-F9 ghost article after product delete · D12-F1
`mcp_tool_calls.actor_id` drift · D13-F1 no discoverable sign-out. (D11-F6 heading order, P3.)

Carried from D2: **D2-F1** ILWIR10 shadowed by the XP reward catalogue, **D2-F2**
`orders.member_discount_pct` stays 0 while the cents carry the discount.

## What the owner must do (cannot be done by an agent)

1. **Apply the `clubs.verified` migration** (D4-F1) and reconcile `mcp_tool_calls.actor_id` (D12-F1) —
   both are migration drift; two in one phase means the deploy pipeline is not verifying schema.
2. **OD-2 data fix** — archive/deactivate `qa-free-dua-card` and `qa-ramadan-training-plan`, then the
   `PUBLIC_CATALOGUE_EXCLUDED_SLUGS` stopgap can be deleted.
3. **Archive/cancel the 8 QA sessions** in `sitemap-sessions.xml` (D11-F8) — they are publicly
   indexable with `[QA-V4-SESSIONS]` titles.
4. **Decide on D8-F1** — the five worship analytics events need a product decision, not a code patch.
5. **MCP OAuth test client** — needs a named approval to register, then a 75-minute soak (D9).
6. **HitPay sandbox confirmation** and the founder password for the host view (D1 carry-over).
7. **D13 ✍ steps** — OTP entry, reset-password send, sign-up submit, change-password.

## What an agent can still close

- D5 remainder: waitlist, player leave/removal, join-while-locked in isolation (needs a second MCP
  identity or a public fixture), paid session + DuitNow QR, check-in scan on match day.
- D6/D7 flows: Flex propose→confirm→result→dispute, organizer fixture management (needs an organizer
  QA seat).
- D12: TestSprite suite + `speckit-converge`; vitest cases for D3-F4 and D4-F1.
- D11: re-measure `/leagues` CLS and `/` LCP after fixes; measure INP with a real interaction.
- D13: sign-out once D13-F1 is fixed.

## Honest summary

The store, the admin console, security/RLS, performance and the MCP surface are **deeply verified** —
130 admin routes, 31 store routes, a full product lifecycle, an order state machine walked end to end,
a 273-table RLS audit with IDOR probes, and a Lighthouse matrix. That is real coverage, not a checklist
tick. But the phase cannot be called finished while five P1s are open, three lanes are flow-unverified,
and the exit criterion itself says "D10 has 0 findings".
