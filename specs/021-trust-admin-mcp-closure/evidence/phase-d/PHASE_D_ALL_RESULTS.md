# PHASE D — ALL RESULTS (single index for every agent)

Last updated: 2026-10-21. Branch `fix/017-launch-blockers`, live app `https://ilwirsports.app`,
deployed build **`556481d6`**, live DB project **`30f83fcd-12f5-4c50-9ee3-df47d5332543`**
(`mvsmlwgemeyhdeaecimf.supabase.co`).

Read this file first, then open the lane file you need. Every claim is reproducible from the script
named beside it.

---

## 0. Headline

**Phase D is NOT complete.** 7 lanes complete, 4 partial, **4 P1 defects open**.

The exit rule (`PHASE_D_PROMPT.md` §606) requires D1–D8 fully browser-proven, D10 with **0 findings**,
and an error-log diff of **0**. None holds.

---

## 1. Lane status → evidence file → commit

| Lane | Status | Evidence | Commit |
| --- | --- | --- | --- |
| D0 preflight, accounts, grants | complete | `entry-gate-and-accounts.md` | earlier |
| D1 attack pass, journeys A/B/C/H | complete | `d1-live-checks.md` | earlier |
| D2 store buyer | complete | `d2-store-buyer.md` | `1c81d08f1` |
| D3 store admin | complete | `d3-store-admin.md` | `8de7230c9` |
| D4 admin console (130 routes) | complete | `d4-admin-routes.md` + `admin-routes.csv` | `9ee5db170` |
| D5 sessions | partial | `d5-sessions.md` | `d4b727c58` |
| D6 Flex league | render-only | `d678-flex-leagues-clubs-deen.md` | `daf1b4bbe` |
| D7 Team league | render-only | same | `daf1b4bbe` |
| D8 clubs / Deen / profile / membership | partial (2 findings) | same | `daf1b4bbe` |
| D9 MCP connector | partial (OAuth blocked) | `d9-mcp-connector.md` | `a46e8c82d` |
| D10 security & RLS | complete (5 findings) | `d10-security-rls.md` | `9ee5db170` |
| D11 perf / a11y / SEO | complete (INP unmeasured) | `d11-perf-a11y-seo.md` | `15ba8ccf2` |
| D12 regression lock | partial | `d12-regression-lock.md` | `dc15860ab` |
| D13 auth | partial | `d13-auth.md` | `ca2d359fe` |
| — consolidated status | — | `phase-d-status.md` | `fcb883503` |
| — fixes & corrections | — | `phase-d-fixes-and-corrections.md` | `eb39cf764` |

## 2. OPEN DEFECTS

### P1 — 4 open

| ID | Summary | Where | Fix |
| --- | --- | --- | --- |
| **D3-F4** | `refunded` reachable via `store_update_order_status` / `updateOrderStatusCore`; bypasses the refund workflow (no provider refund, no commission reversal, no restock) and is terminal | `order-transitions.ts`, `admin.functions.ts` | refuse `refunded` in the fulfilment mutation |
| **D3-F6** | Feed diff uses the composite `itemGroupId` (`uuid:packageCode`) as `products.id`, so every packaged product reads "Product no longer live" and no mismatch is computed; MCP `feed_preview_diff` returns `read_failed` | `store-feed-diff.functions.ts` (MCP side already fixed at HEAD) | split the id, check the error instead of discarding it |
| **D4-F2** | All 7 `/admin/notifications*` routes fail with `Cannot read properties of undefined (reading 'rest')`; five distinct server fns affected. **Not** schema drift — `push_campaigns`/`notification_history` have every selected column | admin notifications server fns | needs a deploy-time trace |
| **D8-F1** | 303 worship analytics events exist (user-linked, `nearest_mosque_load.distance_m`) against an explicit "zero worship analytics" requirement | `analytics_events` | stop emitting + delete rows |

### P2 / P3 — 22 open

D3-F1 publish replay has no idempotency guard · D3-F2 generic `packages_update_failed` copy ·
D3-F3 omitting `package_id` unlinks every variant · D3-F5 store_manager sees an error boundary instead
of the denial notice · D3-F7 preview-order empty state logged as an error · D3-F8 12 sandbox orders
with paid totals and no line items · D4-F3 `/admin/import-audit` 400s · D4-F4 admin gating inconsistent
(crash / shell / 404) · D5-F1 private session returns a dead `/join` link · **D8-F2 `/profile` shows a
cancelled tier as "Active"** · D9-F1 inconsistent error hints · D10-F1 anon reads store AOV ·
D10-F2 anon enumerates admins · D10-F3 anon reads any membership tier · D10-F4 security comments in the
bundle · D10-F5 participant rows over-expose booking metadata · D11-F1 `/leagues` CLS 0.222 ·
D11-F2 `/` LCP 2666 ms · D11-F3 `/sessions` ARIA list children · D11-F4 map markers unnamed ·
D11-F5 label/content mismatch · D11-F6 heading order · D11-F7 public session `noindex` ·
D11-F8 8 QA sessions sitemapped · D11-F9 ghost article after product delete.
Carried from D2: D2-F1 ILWIR10 shadowed, D2-F2 `member_discount_pct` stays 0.

### CLOSED / WITHDRAWN

- **D4-F1 CLOSED** — `clubs.verified` migration applied live; `/admin/clubs` now renders, zero console errors.
- **D12-F1 code fixed** (pending deploy) — `admin.notifications.audit.tsx` used `actor_id`/`tool_name`/`input`.
- **D13-F1 WITHDRAWN** — sign-out exists at the bottom of `/profile`.

## 3. PROVEN GREEN (what is actually verified live)

- **130/130 admin routes** HTTP 200, zero uncaught page errors (`admin-routes.csv`).
- **31/31 store + order routes** 200, zero page errors; full product lifecycle incl. publish gates,
  stale-token refusal, safe delete, `[has_orders]` refusal.
- **Flagship restored byte-identical** (30 variants, 3 packages, 0 null) after the package probe.
- **Order state machine** walked paid→packed→shipped(tracking)→delivered with every illegal edge
  refused and the payment guard holding; 7 transitions → 14 audit rows; packing slip renders.
- **Refund guards**: `no_captured_payment` refusal; sandbox dry-run reads 1805¢ back.
- **RLS 273/273 tables**; anon has no grants on the sensitive tables; authenticated is own-rows-only;
  every forbidden write errored **and** wrote no row; IDOR returns 0 rows; no service-role key ships.
- **Lighthouse**: `/store` and the PDP 100/100/100/100 mobile; `/` CLS 0.01.
- **MCP**: 110 tools, 14 refusals all `[code] message`, zero dropped connections.
- **Auth**: login validation, wrong-password, correct login, admin gate, signup consent, forgot-password.
- **Session lifecycle**: create → code → roster → join → lock → cancel → delete, private guard holds.
- **Client error logs**: 340 rows, zero e-mail/phone.

## 4. NOT VERIFIED (be honest with the next agent)

| Area | Why |
| --- | --- |
| Flex match flow, organizer fixture management | needs an organizer QA seat + competition writes |
| Paid session, DuitNow QR, waitlist, player leave/removal, check-in scan | needs a second identity, a payment rail, or match day |
| Membership purchase / upgrade | moves money |
| Profile edit, phone OTP, reset-password send, sign-up submit, onboarding | owner ✍ steps + outbound e-mail |
| MCP OAuth (`offline_access`, 75-min soak) | needs a registered test client (owner approval) |
| INP (<200 ms) | needs a real interaction trace |
| TestSprite suite, `speckit-converge` | not run |
| HitPay live-mode confirmation | owner |

## 5. Scripts (all under `scripts/qa/`)

| Script | Purpose |
| --- | --- |
| `mint-auth-state.mjs` | mint a saved Supabase session (`QA_EMAIL`/`QA_PASSWORD` env only). **Re-mint before every run — each run consumes the refresh token.** |
| `d3-store-roles.mjs` | store_manager vs player vs admin on store/admin surfaces |
| `d3-store-routes.mjs` | 31 store + order routes as admin |
| `d3-feed-diff-probe.mjs` | proves the feed-diff "Product no longer live" defect |
| `d4-admin-sweep.mjs` | **the 130-route admin sweep → `admin-routes.csv`** |
| `d4-clubs-recheck.mjs` | verifies `/admin/clubs` after the migration |
| `d5-private-join.mjs` | non-invited player vs a private session |
| `d678-surfaces.mjs` | 15 league/club/deen/profile/membership routes |
| `d67-league-probe.mjs` | league page + organizer-console gate |
| `d10-role-matrix.mjs` | role × table matrix + write probes + IDOR (needs `QA_ANON_KEY`) |
| `d10-denied-reprobe.mjs` | long-settle denied re-probe (fixes the 4.5 s false positives) |
| `d13-auth.mjs`, `d13-triage.mjs`, `d13-signout2.mjs` | auth validation and sign-out discovery |

## 6. Facts that save the next agent an hour

1. **Each Playwright run consumes the stored Supabase refresh token** — re-mint immediately before use.
2. Supabase REST needs the **anon key as `apikey`** and the **user JWT as `Authorization`**; using the
   JWT for both returns a bare 401.
3. The packing-slip URL is `/admin/orders/$id/slip` — the `_` in `admin.orders_.$id.slip.tsx` is only
   the flat-route separator; `/admin/orders_/…` 404s.
4. `/admin/store/preview/order/$id` reads `preview_orders` (sandbox, currently empty), so a real order
   id correctly yields "Order not found".
5. `store_set_variants` **nulls `package_id` when the key is omitted** — always send it for packaged
   products (D3-F3).
6. `e2e-accept-20260923-user2@ilwirsports.app` is **not** an admin despite the credential audit.
7. The `PUBLIC_CATALOGUE_EXCLUDED_SLUGS` guard is the only thing hiding the two QA digital fixtures
   from the public catalogue; the view and anon RLS still admit them (OD-2 pending).

## 7. Owner actions still required

1. **D4-F2** — trace the notifications server-fn failure (needs a deploy with source maps).
2. **D8-F1** — decide the worship-analytics policy, then purge the 303 rows.
3. **D8-F2** — fix the tier badge to respect `status`.
4. **OD-2** — archive `qa-free-dua-card` and `qa-ramadan-training-plan`.
5. **D11-F8** — archive/cancel the 8 QA sessions in `sitemap-sessions.xml`.
6. **Deploy** the branch so the D12-F1 fix and the D3-F6 MCP fix go live.
7. **MCP OAuth test client** + 75-minute soak.
8. **D13 ✍ steps** (OTP, reset send, sign-up, change-password).
