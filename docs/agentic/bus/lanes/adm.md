<!-- source: phase-e/lg (2026-10-23_13:29) -->
claimed_by: none
heartbeat: -
# Lane ADM: status (only this lane writes here)

status: converged
tasks: 5/5 (T070, T071, T072, T073, T074)
last_commit: 9e09e9b2b — `feat(022-adm): T071 /admin/signups, and pin the promo-codes surface that exists`
focused_tests: PASS — 022-adm-sessions 12/12 · 022-adm-promo-signups 10/10 ·
022-adm-archive-test-data 7/7 · 022-adm-feature-flags 10/10 (39 in-lane), plus
022-ux-a11y 11/11 for the shared probe change. `tsc --noEmit` clean.

## Closed

| Task | What changed | Commit |
|---|---|---|
| T070 | `/admin/sessions`: `listStaffSessions` (search over title, status, city, inclusive date bounds on `start_at`, paged) + `getStaffSessionRoster` (participants, `paidCount`), both re-checking the staff role server-side. Route with filters, rows, roster drawer and cancel-with-reason; the dialog will not send a reason under 3 chars and the roster shows how many already paid, because cancelling that session is a refund event. Nav entry under Play. | `f5cfdf340` |
| T071 | `/admin/signups` over a new staff-gated `listRecentSignups`, showing the onboarded/pending split (the only reason a signups list exists). Promo codes were **already built** — `listDiscountCodes`/`upsertDiscountCode`/`deleteDiscountCode` + `PromoCodesSection` on `/admin/store/offers` — so they are pinned rather than duplicated. | `9e09e9b2b` |
| T072 | `setFeatureFlags` server fn (auth + `has_role` re-checked in the DB with the method bound, service-role write, `updated_by` from the session, bulk cap 50, one audit row per call). The page's three write paths (save, quickToggle, bulkSet) all go through one `writeFlags()` helper; zero client upserts remain. | `27dbbd230` |
| T073 | The archive-test-data tool was **already implemented** before this lane started. T073 was therefore proof, not construction: preview must pass `confirm: false`, the archive button is disabled until a preview exists, `window.confirm` precedes the write, and the handler contains no `.delete(` at all (it withdraws). | `c5e68317b` |
| T074 | Self-audit — below. | — |

## T074 self-audit

- **Two of the four open tasks were already done before the lane started**
  (T071's promo half, T073 in full). Recorded rather than claimed as new work:
  T073's commit is `test(...)`, not `feat(...)`, precisely because the code was
  not written here.
- No `TODO`/`FIXME` in any file this lane touched. No stub, no disabled
  assertion.
- **Server-side authority, not nav hiding** — the lane's stated rule. Both new
  read functions call `has_role` themselves; `/admin`'s `beforeLoad` is treated
  as a presentation gate, never as the boundary.
- One writer per concern: `writeFlags()` for flags, `listStaffSessions` for the
  sessions index, `listRecentSignups` for signups. No page writes a table from
  the browser client.
- Every new list surface has loading / restricted / failed / empty / success
  states via `StoreAdminSurfaceState`, which is the shared component, not a
  fourth copy of the same five branches.

## Closes a REQUEST that was raised against this lane

- **Lane S's REQUEST to ADM** (`src/routes/admin.tsx` errorComponent): done in
  `f5cfdf340`. The `/admin` layout now branches on `isAdminDenied` and renders
  `AdminAccessDeniedNotice` instead of "Admin unavailable". That is PD D3-F5 for
  `/admin/users` and `/admin/roles` — the two routes Phase D actually recorded —
  and it was the last place a deliberate denial was dressed up as a crash.
  Pinned by two assertions in `022-adm-sessions.test.tsx` (a denial shows the
  notice; a real failure still shows the panel).

## REQUESTS to other lanes

- **REQUEST to lane MCP** — T063 `admin_feature_flags` can call `setFeatureFlags`
  from `src/lib/feature-flags.functions.ts`. Unblocked since T072.
- **REQUEST to lane SM** — if a store/session MCP tool ever needs a session
  index, `listStaffSessions` in `src/lib/admin-sessions-list.functions.ts` is the
  staff-gated reader. Read-only; do not widen its projection to include
  `sessions.qr_token`, which is column-revoked.

## REQUESTS received (done?)

| From | Request | Status |
|---|---|---|
| S | `admin.tsx` errorComponent must branch on a denial | **done** — `f5cfdf340` |

## Not done, and why

- **No `/admin/promo-codes` route.** Deliberate: the surface exists on
  `/admin/store/offers` and duplicating it would create two things to keep in
  sync. If the owner wants a dedicated URL, it should be a redirect or a nav
  deep-link, not a second implementation.
- **No actions on `/admin/signups`.** Acting on a signup means acting on a
  person; `/admin/users` and `/admin/roles` already do that with their own
  authority. A read-only list is the honest scope.

## TIER PERK IDEAS (owner approves in Phase C)

- TIER PERK IDEA: admin surfaces are staff-only, never tiered. A defensible member-facing hook is a
  **"what's new" card** driven by the same flags (Free sees the list, Pro/Elite get a preview link before a
  flag flips). Proposal only.

## Blockers

- `git fetch origin main` unavailable in this shell → base SHA UNVERIFIED.
