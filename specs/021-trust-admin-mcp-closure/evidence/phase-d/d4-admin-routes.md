# D4 — Admin console route sweep (spec 021, Phase D)

Date: 2026-10-20. Live app `https://ilwirsports.app`, deployed build `556481d6`. Every route in the
deployed route tree (`src/routeTree.gen.ts`, 130 concrete URLs after filling 11 dynamic segments with
real ids) was opened in a real browser as `qa-admin`, then the highest-risk admin-only surfaces were
re-opened as `qa_store_mgr` and as `player_f`.

Artifact: **`evidence/phase-d/admin-routes.csv`** — one row per route with
`route, admin_ok, empty_state, error_state, paging, actions_audited, sm_denied, player_denied,
console_errors, notes`.
Script: `scripts/qa/d4-admin-sweep.mjs` (admin sweep) and `scripts/qa/d10-denied-reprobe.mjs`
(denied re-probe at a longer settle).
Raw: `outputs/browser/d4-admin-sweep.json`.

---

## 1. Admin sweep — 130/130 render, 0 page errors

```
routes=130   admin_ok=130   failed=0
empty_state=6   error_state(heuristic)=11   console_errors=26 (10 routes)
```

Every route returned HTTP 200, stayed on its URL (no bounce to `/admin/login`), rendered more than
200 characters, and raised **zero uncaught page errors**. Six pages legitimately show an empty state
on today's data (e.g. analytics, wishlist, preview checkout).

## 2. Error-state flags — triaged

The `error_state` column is a text heuristic (`/something went wrong|could not load|order not found/`)
and fires on 11 routes. Triaged by reading each page:

| Route | What it really is |
| --- | --- |
| `/admin/store/preview/order/<nil>` | correct empty state ("Order not found" — the preview table is empty), logged as a client error → D3-F7 |
| `/admin/store/mcp-control` | **false positive** — the page renders the tool-usage table; the regex matched a tool name containing "errors" |
| `/admin/notifications`, `/campaigns`, `/campaigns/status`, `/campaigns/<id>`, `/deep-link-tester`, `/monitoring`, `/audit` | **real** — see D4-F2 |
| `/admin/clubs` | **real** — see D4-F1 |
| `/admin/errors` | the client-error console itself; matched on its own copy |

## 3. Console errors — two real defects, two known items

26 console errors across 10 routes. Grouped by cause:

**D4-F1 (P1) — `/admin/clubs` cannot load any club.**
The page throws `Error: column clubs.verified does not exist` and its list query fails with a 400.
`listAdminClubs` (`src/lib/admin.functions.ts:4637`) selects
`id, name, slug, listing_kind, verified, created_at`, and `src/routes/admin.clubs.tsx:131` renders
`club.verified`. The live table has no such column:

```
information_schema: clubs.verified / is_verified / verification_status  → 0 rows
```

The migration that adds it **exists in the repo but was never applied to production**:
`supabase/migrations/20260904030500_clubs_verified_and_audit.sql` →
`ALTER TABLE public.clubs ADD COLUMN IF NOT EXISTS verified boolean NOT NULL DEFAULT false`.
This is migration drift, not a code typo: applying that migration fixes the page. Until then the
admin club list is dead and the community/directory classification toggle (`updateClubListingKind`)
has no list to act on.

**D4-F2 (P1) — the whole notifications admin section is broken.**
All seven `/admin/notifications*` routes fail their client query with
`Error: Cannot read properties of undefined (reading 'rest')` (a TanStack server-function
deserialization of an `undefined` payload) and `/admin/notifications/audit` additionally logs two
`400` resource failures. The **data is fine** — `admin_list_notification_campaigns` returns the one
campaign (`73782ed7…`, "hello", status `sent`) — so the failure is in the admin server-function /
bundle path, not in the table. Net effect: campaign list, campaign detail, campaign status, audit,
monitoring, deep-link tester and the notifications landing page all show their shell with no data.

**D4-F3 (P3) — `/admin/import-audit` issues two failing requests** (400) while still rendering.
Lower impact than the two above but the same class: a query the live schema rejects.

**Known, already recorded:** `/admin/store/preview/order/<id>` logs "Order not found" as a client
error for a legitimate empty state (D3-F7).

## 4. Role gating — inconsistent, and not the designed notice

Same 12 admin-only surfaces, two personas, 11 s settle (the first pass at 4.5 s mislabelled
still-loading pages — corrected here).

### 4.1 `player_f` — denied everywhere, no data flash

| Verdict | Routes |
| --- | --- |
| redirected to `/` | users, roles, permissions-test, authorization-outcomes, auth-email-diagnostics, payments, audit-log, dm-security, xp-audit, import-verify (10) |
| **404 "Page not found"** | `debug-panel`, `client-errors` |

Zero e-mails, zero money cells, zero rows on every one. The two 404s are not a bypass: those route
files exist at HEAD but not in the deployed build, so the public 404 renders — no admin data, no
admin shell. The first pass labelled them "LEAK" purely because the URL stayed inside `/admin`;
the long-settle re-probe shows a plain 404 page.

### 4.2 `qa_store_mgr` — six pages render their shell, four crash

| Verdict | Routes | Data exposed |
| --- | --- | --- |
| **generic error boundary** ("Something went wrong") | users, roles, payments, audit-log | none (0 rows, 0 e-mails) |
| **admin shell + page content** | permissions-test, authorization-outcomes, auth-email-diagnostics, dm-security, xp-audit, import-verify | 0 rows / 0 e-mails on five; permissions-test shows **the caller's own** e-mail and roles |
| 404 | debug-panel, client-errors | none (not deployed) |

`/admin/permissions-test` is the only page showing an address, and it is the store manager's own
(`qa-storemgr@ilwirsports.app`) inside a "Permissions Self-Test" panel that runs 10 RLS/role probes
for the current session. Not a leak — but it is an admin-only diagnostics surface reachable by a
non-admin.

**D4-F4 (P2) — admin-only route gating is inconsistent and never shows the denial notice.**
Across the same surface family a store_manager gets three different outcomes: a crash
(users/roles/payments/audit-log), a working page shell (permissions-test and five DIAGNOSTICS
routes), or a 404 (not deployed). The data-level guards hold in every case, so nothing leaks — but
(a) `AdminAccessDeniedNotice`, the component written for exactly this case, never renders,
(b) an intentional denial is reported to the user as an application error, and (c) every such visit
writes a client-error row. This is the same root cause as D3-F5, one layer up: the admin shell is
not role-aware, so it renders nav links and page frames the caller may not use.

## 5. Honest limits of this sweep

- `paging` and `actions_audited` are **text heuristics** on the rendered DOM, not proof the control
  works. `paging = yes` means the page shows a pager/"load more"; `actions_audited = yes` means the
  page shows mutation verbs (approve/refund/publish/save/…). They are triage aids, not assertions.
- `sm_denied` / `player_denied` are filled only for the 12 sampled high-risk routes (`-` elsewhere).
  The role boundary is proven once per surface family; the other ~118 routes were swept as admin
  only, because each non-admin pass costs a session re-mint.
- Dynamic segments use real live ids, except `campaigns/$campaignId` and `store/preview/order/$id`,
  which use a nil UUID so the empty state is exercised (no campaign row, no preview order row).
- Two routes exist in the repo but not in the deployed build (`debug-panel`, `client-errors`), which
  is why they 404. They will need a re-sweep after the next deploy.

## 6. Findings raised by this lane

| ID | Sev | Summary | Fix |
| --- | --- | --- | --- |
| D4-F1 | **P1** | `/admin/clubs` list fails: `column clubs.verified does not exist`; the migration adding it (`20260904030500_clubs_verified_and_audit.sql`) exists in the repo but was never applied to production | apply that migration (or drop the column from the select and the badge) |
| D4-F2 | **P1** | all seven `/admin/notifications*` routes fail with "Cannot read properties of undefined (reading 'rest')" plus 400s; the campaign data itself is readable | fix the admin notifications server function |
| D4-F3 | P3 | `/admin/import-audit` fires two failing (400) requests | same class as D4-F1/F2 |
| D4-F4 | P2 | admin-only gating is inconsistent for store_manager (crash / shell / 404) and never renders `AdminAccessDeniedNotice`; each denial logs a client error | role-aware admin shell + route guard that renders the notice |

## 7. Lane verdict

All 130 admin routes serve 200 with no uncaught page errors, and the player persona is denied on
every admin surface with no data flash. Two P1 defects make an entire admin section (notifications,
7 routes) and the club list unusable in production; one of them is migration drift that the repo
already contains the fix for. D4-F4 is a UX/consistency defect, not a data exposure.
