# Lane ADM: status (only this lane writes here)

status: in progress (2 of 5 closed)
tasks: 2/5 (T070, T072)
last_commit: 27dbbd230
focused_tests: PASS — T070 4/4; session-core 9/9 + 39 disposable SQL assertions; full tsc session 89469 exit 0. T072 prior 10/10.

## Closed

| Task | What changed | Commit |
|---|---|---|
| T072 | `setFeatureFlags` server fn (auth + `has_role` re-checked in the DB with the method bound, service-role write, `updated_by` from the session, bulk cap 50, one audit row per call). The page's three write paths (save, quickToggle, bulkSet) all go through one `writeFlags()` helper; zero client upserts remain. | `27dbbd230` |

## NOT DONE

| Task | Why |
|---|---|
| T070 | CLOSED locally: guarded paginated list, search/status/date/city filters, roster drawer, reason + explicit cancellation preview/confirm. Reused staff authority; corrected its start_at projection without changing authorization checks. |
| T071 `/admin/promo-codes` + `/admin/signups` | Two new routes over existing server functions. Not reached. |
| T073 archive-test-data UI on `admin.leagues.index.tsx` | Needs `archiveCompetitionTestData` to exist and a dry-run-first confirm. Not reached. |
| T074 self-audit | Partial: the touched files have no TODO and one writer for flags. |

## REQUESTS to other lanes

- **REQUEST to lane MCP** — T063 `admin_feature_flags` can now call `setFeatureFlags` from
  `src/lib/feature-flags.functions.ts`. That was the blocker named in the plan ("MCP T063 runs after ADM
  T072"); it is unblocked.

## REQUESTS received (done?)

- none

## TIER PERK IDEAS (owner approves in Phase C)

- TIER PERK IDEA: admin surfaces are staff-only, never tiered. A defensible member-facing hook is a
  **"what's new" card** driven by the same flags (Free sees the list, Pro/Elite get a preview link before a
  flag flips). Proposal only.

## Blockers

- `git fetch origin main` unavailable in this shell → base SHA UNVERIFIED.

## 2026-10-23 T070 evidence
RED: missing admin route, then actual reused cancellation preview failed on nonexistent starts_at. GREEN: focused 4/4, session contract 9/9 + 39 disposable SQL assertions, tsc exit 0. UI browser/device proof remains Phase D. TIER PERK IDEA: staff controls stay role-gated; Free/Plus/Pro/Elite could receive different opt-in session-discovery filters, owner approval only, no perk implemented.
REQUEST to lane MCP: T054 wrapper should adopt the start_at projection correction from the T070 task commit, preserving all SEC guards.

