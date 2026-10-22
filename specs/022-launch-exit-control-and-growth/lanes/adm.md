# Lane ADM: status (only this lane writes here)

status: in progress (1 of 5 closed)
tasks: 1/5 (T072)
last_commit: 27dbbd230
focused_tests: PASS — 022-adm-feature-flags 10/10. tsc re-running after the route change.

## Closed

| Task | What changed | Commit |
|---|---|---|
| T072 | `setFeatureFlags` server fn (auth + `has_role` re-checked in the DB with the method bound, service-role write, `updated_by` from the session, bulk cap 50, one audit row per call). The page's three write paths (save, quickToggle, bulkSet) all go through one `writeFlags()` helper; zero client upserts remain. | `27dbbd230` |

## NOT DONE

| Task | Why |
|---|---|
| T070 `/admin/sessions` (list, search, filter, roster drawer, cancel with reason) | A new admin route with its own server function, roster drawer and cancel flow. Medium-large; not reached. |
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
