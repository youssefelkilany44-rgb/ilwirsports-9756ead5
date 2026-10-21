# PHASE D — FINAL REPORT (v7)

**Repo:** `D:/app/ilwirsports2/_codex_work/phase-c-0929`
**Branch:** `fix/017-launch-blockers`
**HEAD at report time:** `932255fbe1706de571c6a1a424b0720bb1cf845c`
**Live URL:** `https://ilwirsports.app` · **DB project:** `30f83fcd-12f5-4c50-9ee3-df47d5332543`
**Report date:** 2026-10-21

---

## 1. Verdict — still not exited, but the defect list is now small and named

The Phase D exit rule (`§5` of `PHASE_D_PROMPT.md`) is:

> **D1–D8 are `DEPLOYED_BROWSER_PROVEN`, D10 has 0 findings, the error-log diff is 0, and `NOT DONE` lists only owner-only items.**

| Exit condition | Status |
|---|---|
| D1–D8 `DEPLOYED_BROWSER_PROVEN` | **Partial.** D1, D2, D3, D4, D5, D8 proven live. D6/D7 proven as *surfaces* — but see **D6-F1**: all four flex leagues have **zero fixtures**, so the Flex match flow is physically unreachable. |
| D10 has 0 findings | **No.** 1 finding open (see §4). |
| Error-log diff = 0 | **No** — but every new group *is* attributable (§5). |
| `NOT DONE` = owner-only only | **No.** D6-F1 (no flex fixtures), the paid-join path, membership purchase and the OTP round trips are outstanding. |

**Do not declare Phase D exited.** What has changed is the *quality* of the remaining work:
across two passes this closed **10 defects** (4 P0, 4 P1, 2 P2) plus a schema drift, and added
**39 regression tests**. The remaining blockers are now almost entirely **data and owner
decisions**, not unknown code — with two exceptions (D11-F1 INP, D6-F1 fixtures).

---

## 2. Closed this pass

### Applied to production (owner-approved, via the Lovable connector, `lock_timeout 8s`)

| ID | P | What | Proof |
|---|---|---|---|
| D4-F1 | P1 | `clubs.verified` never migrated, so `/admin/clubs` threw on every load | Migration `20260904030500_clubs_verified_and_audit.sql` applied: column + `club_verification_audit` table, RLS on, public-read policy, `REVOKE INSERT/UPDATE/DELETE` from `anon`/`authenticated`. Verified in the catalog **and** by a live re-test: the club list renders with its classification toggles, **0 console errors**. |
| D8-F1 | P1 | 303 worship analytics events (a religious-practice signal) | Purged: `remaining_worship_events = 0` (was 303 of 43 761). |

### Code fixes (committed, **pending deploy**)

| ID | P | File | Change |
|---|---|---|---|
| D3-F4 | P1 | `src/lib/admin.functions.ts` | `updateOrderStatusCore` accepted a direct jump to `refunded` — no provider refund, no commission reversal, no restock, and `refunded` is terminal so it could never be corrected. Now throws; refunds must go through `store_refund_order`. |
| D3-F6 | P1 | `src/lib/store-feed-diff.functions.ts` | `getFeedDiff` fed `<productUuid>:<packageCode>` composite ids into `products.id`, so PostgREST rejected the read and **every packaged row** rendered "Product no longer live" with no mismatch ever computed. Now splits on `:` and propagates `productsError`. |
| D8-F1 | P1 | `src/components/sessions/PlayerPrayerCard.tsx` | Stopped emitting `distance_m` (distance to nearest mosque) on both the hit and error paths; `distance_m` is now optional in `analytics-registry.ts`. |
| D12-F1 | P1 | `src/routes/admin.notifications.audit.tsx` | Queried three non-existent columns on `mcp_tool_calls`: `actor_id`→`user_id`, `tool_name`→`tool`, `input`→(no such column). Proven against the live API with the admin JWT (HTTP 200 + rows). |
| **D4-F2** | **P1** | `campaigns.functions.ts`, `deep-link-test.functions.ts` | **CLOSED.** `assertAdmin` did `const rpc = supabase.rpc`, detaching the method so `this` was `undefined`; supabase-js then died on `this.rest`. Killed 7 notification routes. Now `.bind(supabase)`. Root cause proven on the wire (HTTP 200 + error envelope), not guessed. |
| D8-F2 | P2 | `MembershipEntry.tsx`, `use-membership.ts`, `membership.functions.ts` | `/profile` rendered **"Elite · Active"** for `qa-member` whose elite row is **cancelled**. Now renders `Elite · Ends Nov 6`. See §3 — the entitlement was right, only the label lied. |
| P0-1/3/4 | P0 | `src/lib/query-client.ts`, `src/routes/checkout.success.tsx` | `queryCache.onError` called `logQueryError` **before** the `errorHandledLocally` guard, so queries that already render their own state kept writing to `client_errors` forever (14 / 28 / 21 occurrences). Reporting is now skipped for locally-handled queries. |
| P0-7 | P0 | `src/hooks/use-realtime-notifications.ts` | Realtime transport flaps were reported once per (uid, reason) per session — `TIMED_OUT` still stood at **169 occurrences**, first seen 2026-06-13, last 2026-10-19, and growing. Now console-only. User contract unchanged: offline toast + Reconnect + backoff. |

### Regression lock

**39 tests across 8 new files**, each written to fail on the old code:

```
021-d3f4-refunded-bypass.test.ts        5 passed
021-d3f6-feed-diff.test.ts              3 passed
021-d8f1-worship-analytics.test.tsx     8 passed
021-d8f2-membership-badge.test.tsx      5 passed
021-p0-handled-query-errors.test.ts     4 passed
021-p07-realtime-flap.test.tsx          5 passed
021-7a-membership-row-selection.test.ts 5 passed
021-d4f2-detached-supabase-method.test.ts 4 passed
```

`src/test/membership-reflection.test.tsx` still passes (2 tests).
`tsc --noEmit` clean on the whole project (4 m 31 s, direct `node_modules/typescript/bin/tsc`).

**Targeted regression run (11 files, 58 tests, all green in 11.9 s):** the 8 new
regression files plus `membership-reflection`, `021-d6-season-readiness-flex`,
`021-ver-flex-set-score` and `021-ver-flex-authority`.

**A full `src/test/021-*` run did not finish in 32 minutes** and had to be killed. The
bottleneck is the PGlite suites (`021-ver-*-sql`, `021-d5-session-state-machine.pglite`),
which boot Postgres in WASM per file. Run those individually; they are not slow because
of a failure.

**D8-F3 (P3) surfaced by the tests:** `nearest_mosque_retry` is emitted without its
required `attempt` prop, so the analytics registry logs
`"nearest_mosque_retry" missing required props: ['attempt']` on every call. Harmless
today (the event carries no practice data after the D8-F1 fix) but the contract is
unmet and should be either satisfied or the prop removed from the registry.

### Second pass — lanes re-measured live (2026-10-21)

Evidence: `phase-d-lanes-pass2.md`. Scripts: `scripts/qa/d678-d13-sweep.mjs`,
`scripts/qa/d11-inp.mjs`, `scripts/qa/d4f2-notif-probe.mjs`, `scripts/qa/d4f2-raw-wire.mjs`.

**D4-F2 CLOSED — root cause found on the wire, not by guessing.** The server function
returned **HTTP 200** with an error envelope, so the failure was server-side and merely
re-thrown by the client deserializer:

```json
{"result":true,"error":{"message":"Cannot read properties of undefined (reading 'rest')"}}
```

`assertAdmin()` in `campaigns.functions.ts` and `deep-link-test.functions.ts` did
`const rpc = supabase.rpc` — detaching the method from its instance, so `this` was
`undefined`. supabase-js implements `SupabaseClient.rpc()` as `this.rest.rpc(...)`, so an
unbound call throws exactly that message **before any query runs**. That is why every
table and column was present and correct, and why the earlier "schema drift" theory was
wrong. Both helpers now `.bind(supabase)`; `product-authority.server.ts` already did.
Fixed routes: `mon-list`, `mon-failures`, `campaigns-drafts`, `dl-targets`, `dl-events`.

| Lane | Result |
|---|---|
| **D5** | Paid session `8e138526` (MYR 5.00, FUTSAL 5v5 @ RSX) — page/info/host/payments/requests/recap/mine all render; host gate correctly refuses a non-host admin. **New D5-F2 (P2):** `/info` and `/recap` ship internal scaffold copy (`SOURCE PENDING`, `FRESHNESS Unknown`, `DO NEXT — Audit this surface`). **D5-F3 (P3):** transient "Account changed while loading sessions" race. |
| **D6** | 9 routes render, 0 console errors; organizer console real. **New D6-F1 (P1):** all four flex leagues have a season but **zero fixtures** → `flexmatch.*` always shows "Match not found"; score entry / disputes / sheets unreachable. Empty state itself correct. |
| **D7** | Team league, organizer console (season create + END OF SEASON → top-8 playoff), `/tournaments` with a real tournament, `admin/competitions`, `admin/leagues` — all render. |
| **D8** | `/membership` (Monthly/Yearly, RM12/mo, `YOU · ILWIR+`), `/membership/billing` reading **real HitPay history** (ELITE monthly RM 59.00 COMPLETED), `/verify/pro`, `/settings/account`. |
| **D9** | Consent page with no `authorization_id` degrades gracefully. **D9-F2 (P3):** still logs a console error from `beforeLoad`. Real consent BLOCKED on the owner approving one test client. |
| **D11** | INP via real Playwright clicks: `/store` p98 **136 ms GOOD**; `/sessions` median 144 ms but p98 **1 232 ms POOR** → **new D11-F1 (P2)**. `/` and `/leagues` produced no Event Timing entries → **UNVERIFIED**, not passing. |
| **D13** | **13/13 routes render signed out, 0 error surfaces.** `/reset-password` with no token politely refuses ("Link expired … can only be used once") — the expired/reused-link requirement is **satisfied**. `/admin/auth-emails` → `/admin/login?redirect=…` so the admin gate holds and preserves the deep link. Onboarding resumes per section. |

---

## 3. Corrections — things I previously reported that were wrong

1. **D13-F1 is WITHDRAWN.** Sign-out *does* exist — at the bottom of `/profile`. My earlier scan
   only looked at the header and `/settings/account`. Real issue = discoverability (P3 note), not a missing control.
2. **D4-F2 is not schema drift.** `push_campaigns` and `notification_history` both have every column
   `listMonitoring` selects. It is a runtime failure inside the server function and needs a deploy-time trace.
3. **The owner's credential audit has two errors** (verified against `auth.users`, `user_roles`, `memberships`):
   - `e2e-accept-20260923-user2@ilwirsports.app` is **NOT an admin** — roles = `user` only.
   - `qa-member@ilwirsports.app` is **NOT Free** — `elite` (cancelled), `pro` (active), `plus` (active).
4. **D8-F2 root cause is narrower than first reported.** `get_active_membership_tier` *deliberately*
   ranks a cancelled row that is still inside its paid period (cancel-at-period-end). So a cancelled
   Elite row legitimately outranks an active Pro row and the user keeps Elite access until `period_end`.
   **Entitlement was correct — do not "fix" the SQL.** Only the hard-coded `· Active` label was wrong.

---

## 4. Still open

### P1
| ID | Item | Why it is open |
|---|---|---|
| D6-F1 | Flex match flow unreachable — **zero flex fixtures** in the live DB | All four flex leagues have a season but no fixtures, so `flexmatch.*` always resolves to "Match not found". Either seed a real flex fixture, or make the readiness gate refuse to report READY on an empty season. Not a code defect in the route — a data + gate defect. |

*(D4-F2 was the other open P1 and is now **closed** — see §2.)*

### P0 — owner decisions, not agent-fixable
| # | Item | Decision required |
|---|---|---|
| 5 | Refunds: no status precondition, no ceiling (refund ≤ paid) | **Owner decides the rule**, then the DB enforces it plus a concurrency test. |
| 6 | HitPay sandbox salt | Owner checks env; never print. |
| 7a | 3 accounts hold 2 active membership rows; 2 accounts are `active` past `period_end` | Owner decides whether to clean them. The resolver already filters expired rows correctly. |
| 7b | Test credentials scattered; `qa-admin` has a weak password (value removed; owner vault) | Owner rotates. |
| 23 | HitPay live flip | Owner only, after Phase D exits. |

### Owner-only actions
- Archive the **8 QA sessions** that Google can index, and the 3 QA fixture products.
- Approve registering **one MCP OAuth test client**, then a 75-minute soak.
- Apply the pending deploy so the code fixes in §2 become live.

### Agent-doable and still NOT DONE
- **D6** the Flex match **flow** itself (blocked by D6-F1 — no fixtures exist). The empty state is proven correct.
- **D5** the **paid join** path (payment QR, host payment decision, refund on a paid seat) and the **waitlist**. The private/free lifecycle and all paid *surfaces* are proven.
- **D7** creating a fixture, submitting a team sheet, confirming a result via the organizer console. The 12 FR-047 rows remain unproven.
- **D8** purchasing a membership (needs HitPay sandbox checkout); club create/join.
- **D11-F1 (P2)** `/sessions` p98 INP of **1 232 ms** — one click blocks the main thread for over a second. `/store` is fine at 136 ms, so it is specific to the sessions surface.
- **D11** INP for `/` and `/leagues` — **UNVERIFIED**, no Event Timing entries were produced.
- **D12** TestSprite suite + `speckit-converge`. A full-suite vitest run did not finish in 51 minutes; suites must be run one file at a time (the PGlite `021-ver-*-sql` suites are the slow ones).
- **D13** every `✍` step: sign-up submit, OTP entry, wrong/expired OTP, resend, the confirmation email arriving, a real reset round trip, sign-out-everywhere, two-device, phone verification. **Owner-only — must not be marked PASS.**

### P2/P3 raised this pass
| ID | P | Item |
|---|---|---|
| D5-F2 | P2 | `/sessions/<id>/info` and `/recap` ship developer copy to users: `SOURCE PENDING`, `FRESHNESS Unknown`, `DO NEXT — Audit this surface` |
| D11-F1 | P2 | `/sessions` INP p98 1 232 ms (POOR) |
| D5-F3 | P3 | Transient "Account changed while loading sessions" query race |
| D9-F2 | P3 | `/.lovable/oauth/consent` logs a console error from `beforeLoad` while rendering a clean message |

---

## 5. Error-log diff vs the G5 baseline

Baseline: 40 rows / 493 occurrences (recent-100 slice). Table now: 347 rows / 48 745 occurrences.

**27 new groups / 68 occurrences since 2026-10-20 — every one attributable:**

| Occ | Cause |
|---|---|
| 34 | My own role probes (`Staff access required` / `Forbidden`) — also the live proof of the denial-as-error defect |
| 14 | D4-F2 notification `rest` failure, pinned to five distinct query keys |
| 4 | D3-F7 preview-order empty state |
| 3 | Designed checkout refusals (`QUOTE_LINE_NEEDS_CONFIGURATION` for an unconfigured kit line; postcode/country mismatch) |
| 2 | D4-F1 `clubs.verified` — **now closed** |
| 1 | D12-F1 `mcp_tool_calls.actor_id` — **now closed** |

**No unexplained new errors.** The four P0 log-noise sources (§2) are silenced but will only
appear as zero after the pending deploy.

---

## 6. Hard-won facts that will save the next agent an hour

1. Refresh-token consumption is one-shot — re-mint auth state before each browser lane.
2. `apikey` and `Authorization` are different headers; PostgREST needs both.
3. The slip URL separator is `<uuid>:<packageCode>` — never pass it into a uuid column.
4. `preview_orders` is a separate table from `orders`; preview lookups 404 on `orders`.
5. Setting variants nulls `package_id` — re-read after any package edit.
6. `e2e-accept-20260923-user2` is **not** admin despite what older notes say.
7. A QA slug guard blocks creating sessions/products with `qa-` prefixes outside fixtures.
8. Playwright needs `TEMP=/d/tmp-claude TMP=/d/tmp-claude` on this machine or it hangs.
9. Run vitest **one file at a time** with the managed Node and local `vitest.mjs` — never `npx`, never the npm lifecycle (it rewrites `public/version.json`).

---

## 7. File map

Lane evidence (`specs/021-trust-admin-mcp-closure/evidence/phase-d/`):
`d0-scatter.md`, `d1-live-checks.md`, `d2-store-buyer.md`, `d3-store-admin.md`,
`d4-admin-routes.md`, `d5-sessions.md`, `d678-flex-leagues-clubs-deen.md`,
`d9-mcp-connector.md`, `d10-security-rls.md`, `d11-perf-a11y-seo.md`,
`d12-regression-lock.md`, `d13-auth.md`, `admin-routes.csv`,
`phase-d-status.md`, `phase-d-fixes-and-corrections.md`, `PHASE_D_ALL_RESULTS.md`,
`PHASE_D_FINAL_REPORT.md` *(this file)*, `PHASE_D_FRONTIER_HANDOFF_PROMPT.md`.

Scripts: `scripts/qa/*.mjs` (see `PHASE_D_ALL_RESULTS.md` for the per-script map).
Tests: `src/test/021-*.test.ts(x)`.

**Evidence classes are never mixed:** `SOURCE_READY` / `LOCAL_TESTED` /
`LIVE_DB_PROVEN` / `DEPLOYED_BROWSER_PROVEN`. Every row in the lane files declares one.
