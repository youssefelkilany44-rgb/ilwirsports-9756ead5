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
