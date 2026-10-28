# Live admin walk — 29 October 2026

The owner asked to *"live click through the admin, all tabs… no hidden things"* and supplied a QA
admin account. This is what a real browser found.

**What was tested.** 119 admin URLs on `https://ilwirsports.app` — the 101 sidebar entries, the six
store sub-tabs the sidebar does not list, and the twelve URL-only routes. Each was loaded in Chrome
at 1440×900 and again at 375×812, with console messages, page errors, HTTP failures and horizontal
overflow recorded, and a screenshot kept.

**What was not tested.** The deployed build, not this branch. `work/ms-1028` is 50 commits ahead of
`origin/main` and none of them are published, so the error surfaces and store fixes in this branch
were not on the site being walked. Behaviour that needs a write (creating a product, refunding an
order, publishing an article) was not exercised — this pass reads, it does not mutate production.

---

## Result

| | |
|---|---|
| Routes loaded | **119 / 119** |
| Crashes (no render) | **0** |
| Operator-facing alerts | **0** |
| Horizontal overflow at 1440 | **0** |
| Horizontal overflow at 375 | **0** |
| Routes that redirected | 2, both intentional |
| Routes without the admin shell | 6, all intentional |
| Real defects found | **1** |

Every route rendered real content. The smallest was `/admin/debug-clubs` at 141 characters, which is
a developer dump and correctly short.

### The two redirects

`/admin/audit` → `/admin/audit-log` and `/admin/notifications` → `/admin/notifications/campaigns`.
Both are deliberate aliases; no dead end.

### The six routes without the sidebar

`/admin/debug-clubs`, `/admin/debug-serverfn`, `/admin/rpc-errors`, `/admin/sw-errors`,
`/admin/uk-seo` and `/admin/notifications/hitpay-simulator` render outside the admin shell. They are
engineering diagnostics reached by URL or by a row link. This is recorded in
`docs/agentic/ADMIN_URL_ONLY_ROUTES.md`, including why they cannot be added to `ADMIN_NAV_HIDDEN`.

---

## The defect: `/admin/import-audit` fails two of its own queries on every visit

Opening the page fires four failing requests and four console errors, every time, for every admin.

**1. Three 400s — ordering by a column that does not exist**

```
400 /rest/v1/club_members?select=created_at&order=created_at.desc&limit=1
400 /rest/v1/user_deen_settings?select=created_at&order=created_at.desc&limit=1
400 /rest/v1/prayer_logs?select=created_at&order=created_at.desc&limit=1
```

`autoDetectBatch()` probes all 18 audited tables for `created_at`. Those three tables have no such
column, so PostgREST refuses. The error is discarded (`const { data }`), so the page looks fine while
logging noise on every load.

**2. One 403 — counting `profiles` with `select=*`**

```
403 /rest/v1/profiles?select=*
```

Migration `20260911055745` revokes table-level `SELECT` on `public.profiles` and re-grants a **named
column list**. `select=*` expands to columns that were not granted, so the count is refused. The
screen shows the profiles row as `error` with no reason given — confirmed in the live DOM:

```
profiles | 1 | — | DO UPDATE | error | Merged with handle_new_user row
```

**Fix (in this branch, not deployed).** The table contract moved to
`src/lib/import-audit-tables.ts`: `profiles` now counts by `id`, and the three tables without
`created_at` are skipped by the detector. `src/test/026-import-audit-tables.test.ts` pins both rules
(5 tests, green). The page will keep failing on the live site until it is republished.

---

## Signals that were checked and dismissed

These looked like findings and are not. Recording them so nobody re-reports them.

| Signal | Why it is not a defect |
|---|---|
| `FAILED /__l5e/trackevents` on all 119 routes | Lovable's analytics beacon; blocked in this environment, not a product path |
| 11 routes with aborted asset requests | My own navigation cancelling in-flight lazy chunks |
| "Retry" button on `/admin/webhook-logs` | A per-row action to re-send a failed delivery, not an error state |
| `/admin/announcements`, `/admin/branding`, `/admin/play-page-audit` blank on the first pass | My settle window closed before hydration; a 30-second probe showed all three render in 1–3s. The walker was fixed and the run repeated |

---

## What the owner should do next

1. Republish, so the import-audit fix and the branch's admin error surfaces reach production.
2. Re-run this walk after publishing — the same command, same account, and the defect list should be
   empty.

```bash
QA_ADMIN_EMAIL=… QA_ADMIN_PASSWORD=… node scripts/admin-live-walk.mjs
node scripts/admin-walk-report.mjs
```

Raw evidence: `docs/agentic/evidence/admin-walk-2026-10-29/results.json` (per-route JSON) and
`shots/` (238 screenshots, kept on disk and gitignored — 22 MB per run).
