# Lane ADM evidence — 2026-10-18 (Phase B, partial)

Branch `fix/017-launch-blockers`. Explicit-path staging only. No push, no Publish, no production migration, no secrets read.

## Tasks

| Task | State | Evidence |
|---|---|---|
| T026 authority parity | ticked earlier | `admin-authority-parity-021` (earlier session) |
| T027 recipient seam | ticked earlier | `admin-recipient-parity-021` (earlier session) |
| T028 MCP admin check | ticked earlier | `mcp-registry-count` (earlier session) |
| T029 exact aggregates | **open (partial)** | Commit `da7175083`. DONE: accounts truth (`admin_account_truth`) and store overview (`staff_store_overview_totals`), both exact in SQL. Proof: `admin-exact-aggregates-021` 9/9, `admin-account-eligibility-021` 5/5, `admin-data-contract-inventory-021` 4/4, all exit 0 on PGlite against an independent JS oracle (6,000 profiles, 10,200+ onboarding events, 2,500 products, 1,500 orders). OPEN: `admin.functions.ts` email stats (`.limit(1000)`, feeds counts), `admin-truth.functions.ts` join funnel (`.limit(20000)`), `admin-user-engagement.functions.ts` (`.limit(2000)` plus unbounded reads that PostgREST also caps at its default row limit). |
| T030 stable paging | **open (partial)** | DONE: `src/lib/admin-page-window.ts` (inclusive window, "Showing X–Y of Z"), and the audit list orders created_at then id with the exact count. `admin-list-pagination-021` 5/5 exit 0. OPEN: `admin-articles.functions.ts` (`.limit(500)`, no pager); `admin.functions.ts` list readers; the UIs in admin.orders, admin.analytics and admin.users. |
| T031 typed KPI states | **open (partial)** | DONE: `src/lib/admin-kpi-state.ts` (ok / empty / error / auth_lapse / offline). `admin.index.tsx` no longer resolves to a silent null; each state has a render branch, and an expired session links to `/login`. `admin-kpi-states-021` 7/7 exit 0. OPEN: `MissionControlTelemetry.tsx` is not typed; server functions still return bare payloads. |
| T032 neutral timezone | ticked earlier | `admin-trust-labels-021` 4/4 (earlier session) |
| T033 journey adapters | **open, not started** | |
| T034 global cursor | **open, not started** | |
| T035 durable read audit | **open, not started** | |
| T036 Journey tab | **open, not started** | |
| T037 ADM self-audit | **open, not started** | Depends on T029–T036. |

## Honest limits

- Every aggregate proof runs on PGlite. The live database has not been run. The owner applies `20261017091000` after a catalog precheck (ADM-G5).
- `admin_account_truth` and `staff_store_overview_totals` check the actor inside the database as well as in TypeScript. Both are executable by service_role only.
- The `classification` response gains one additive field (`unclassified_in_window`). A UI consumer that reads the object strictly would need to accept it. The typecheck passed.
- PostgREST's default row limit silently caps unbounded selects in admin code. This is a systemic risk. Only the sites above were measured. No live row-limit setting was checked.

## Skills loaded (SKILLS TABLE)

| Skill | Invoked how | What it changed |
|---|---|---|
| postgres-patterns | Skill tool | Aggregate SQL and RPC design (count filter, explicit actor, grants) |
| engineering-database-optimizer | Skill tool | Aggregate query shape and the classification join |
| speckit-implement | Skill tool | Procedure for the Phase B run |

Not loaded and therefore not claimed: database-migrations, react-patterns, better-accessibility, api-design, accessibility, engineering-i18n-engineer, testing-accessibility-auditor, dashboard-builder (all named by PIP rows for T030–T037).

## NEXT

1. Email-stat, join-funnel and engagement aggregates (T029 remainder), each with a PGlite oracle.
2. T030 paging, then T031 `MissionControlTelemetry`.
3. T033–T036 journey (adapters, global cursor, durable read audit, Journey tab), then T037.

---

# 2026-10-19 pass — ADM lane closed (T029–T037)

The rows above are the 2026-10-18 state. This section supersedes them for T029–T037.

| Task | Final state | Proof | Exit |
|---|---|---|---|
| T029 | **closed** | `admin-exact-reads-021` 7/7; `admin-exact-aggregates-021` 9/9; `admin-account-eligibility-021` 5/5 | 0 |
| T030 | **closed** | `admin-list-pagination-021` 15/15 | 0 |
| T031 | **closed** | `admin-kpi-server-contract-021` 7/7; `admin-telemetry-kpi-states-021` 4/4; `admin-kpi-states-021` 7/7 | 0 |
| T033 | **closed** | `admin-journey-provenance-021` 6/6 | 0 |
| T034 | **closed** | `admin-journey-global-cursor-021` 7/7 (4,800 events, ties + nulls, each once) | 0 |
| T035 | **closed** | `admin-journey-access-audit-021` 6/6 | 0 |
| T036 | **closed** | `admin-journey-sheet-021` 8/8 | 0 |
| T037 | **closed** | `admin-release-contract-021` 7/7 | 0 |

## What closed T029

The three remaining sites computed totals from a capped sample:

- `admin.functions.ts` email stats read `.limit(1000)` and counted "latest status per message".
  Past 1000 rows every bucket under-reported. Now `fetchAllRows` pages to the end.
- `admin-truth.functions.ts` join funnel read `.limit(20000)` of participant rows. The funnel is a
  count of **distinct journeys**, so a sample was wrong at scale. Now complete.
- `admin-user-engagement.functions.ts` read 2000 profiles and every other table at the PostgREST
  row ceiling, then scored client-side, so tiers, distribution and cohort counts were short. Now
  every input is complete; the helper throws rather than present a partial score.

New module: `src/lib/admin-exact-reads.server.ts` — inclusive `.range()` pages, a short page as
the only end signal, and a hard ceiling that returns `complete: false` instead of lying.

## What closed T030

`listAdminInvites` was a 200-row cap with no total. It now pages in a total order with an exact
count, and `admin.roles.tsx` renders `Showing X–Y of Z`. Orders, users, articles and the audit list
already complied and were re-asserted, not rebuilt.

## What closed T033–T036

New module `src/lib/admin-user-journey.functions.ts`: 13 adapters with explicit column lists, the
worship exclusion at the analytics adapter, a base64url cursor over
`(occurred_at DESC NULLS LAST, source ASC, id DESC)`, and durable read/denied audit rows. The merge
and cursor helpers are pure and exported, so the exhaustive-paging property is proven directly.
`PccJourneyTab` renders six states, source chips, owning links and a cursor "Load more".

## Limits carried forward

- `fetchAllRows` needs a unique tiebreaker; every call site orders by its timestamp then `id`.
- Journey adapters are proven by source contract and the pure core, not against a live database.
  Column names were checked against `types.ts`.
- The Journey tab's error branch is asserted at source level: this runner reports a rejected query
  promise as a test failure before the component can paint. Disclosed, not hidden.
- Live admin authority remains UNVERIFIED until the owner applies
  `20261017090000_has_role_admin_superset.sql`.

## Skills actually loaded this pass

| Skill | Used for |
|---|---|
| security-review | Admin gate review; journey PII exclusion |
| react-testing | Parity, KPI and Journey-tab test shape |
| postgres-patterns | Aggregate vs complete-read decision; distinct-journey counting |
| engineering-database-optimizer | Same decision, from the query-cost side |
