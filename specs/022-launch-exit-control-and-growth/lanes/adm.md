# Lane ADM: status (only this lane writes here)

status: in progress (3 of 5 closed)
tasks: 3/5 (T070, T071, T072)
last_commit: 39a0ad0eb
focused_tests: PASS — T070 4/4; T071 4/4; T073 2/2; session-core 9/9 + 39 disposable SQL assertions; coordinator incremental tsc exit 0.

## Closed

| Task | What changed | Commit |
|---|---|---|
| T070 | Guarded paginated sessions list, search/status/date/city filters, roster drawer, reason and explicit cancellation preview/confirm. Reused staff authority; corrected the `start_at` projection without changing authorization checks. | `68dbe6c0c` |
| T071 | Added guarded `/admin/promo-codes` and `/admin/signups` routes and navigation. Existing admin-only server functions remain authoritative; focused tests cover filtering, empty/error/retry states, and promo editor behavior. | `39a0ad0eb` |
| T072 | `setFeatureFlags` server fn (auth + `has_role` re-checked in the DB with the method bound, service-role write, `updated_by` from the session, bulk cap 50, one audit row per call). The page's three write paths (save, quickToggle, bulkSet) all go through one `writeFlags()` helper; zero client upserts remain. | `27dbbd230` |

## NOT DONE

| Task | Why |
|---|---|
| T073 archive-test-data UI on `admin.leagues.index.tsx` | Existing preview-first UI was independently exercised; task report and checkbox remain pending its separate T073 commit. |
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

## 2026-10-23 T071 evidence
Focused `022-adm-promo-signups.test.tsx` 4/4. Coordinator incremental `tsc --noEmit` exit 0 after the T073 test file existed. Review confirmed route guards, existing server-function admin checks, no email/phone rendering, generic read-failure UI, and filter/pagination state. No server authority was modified. The first runner attempts hit EPERM on temporary Vite/Storybook cache files under the node_modules junction; the focused suite passed with the required elevated cache write.

| Skill | Invoked how | What it changed |
|---|---|---|
| fable-5.1-intelligence-superpowers | Read installed `SKILL.md` before review | Kept the review source-first and required focused/type evidence |
| frontend-patterns | `skill-find` and read installed `SKILL.md` | Matched existing React Query and route conventions; avoided speculative refactoring |
