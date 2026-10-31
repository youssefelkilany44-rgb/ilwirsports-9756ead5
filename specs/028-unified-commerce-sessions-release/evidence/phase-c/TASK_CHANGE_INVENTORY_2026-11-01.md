# Task checkbox inventory — 2026-11-01 MYT

Read-only GPT-6.1 Sol high inventory pinned to integration commit `a47a21388` versus fetched `origin/main` `9a387626e`. Uncommitted documentation and separate worker branches are excluded. Counts describe ledger edits, not proof that the behavior works or has been deployed.

| Spec task file | Existing rows newly checked | New rows already checked | Reopened | Status unchanged | New open rows |
|---|---:|---:|---:|---:|---:|
| 007-launch-readiness-programme | 30 | 0 | 0 | 59 | 0 |
| 022-launch-exit-control-and-growth | 4 | 0 | 0 | 328 | 0 |
| 023-session-lineup-and-clarity | 1 | 0 | 0 | 26 | 0 |
| 024-team-league-phase-a | 1 | 0 | 0 | 57 | 0 |
| 025-store-future-proof | 0 | 0 | 0 | 23 | 0 |
| 026-owner-requests-1028 | 8 | 3 | 0 | 39 | 1 |
| 027-safe-release-convergence | 0 | 48 | 0 | 0 | 7 |
| 028-unified-commerce-sessions-release | 0 | 10 | 0 | 0 | 8 |
| **Total** | **44** | **61** | **0** | **532** | **16** |

These files contain 452 checked and 201 open rows at the pinned commit. Candidate vs main shows 105 additional checked rows (44 transitions, 61 newly added checked rows); 347 checked and 185 open rows were unchanged. Spec 028 has 77 original task headings without checkboxes, excluded from this count.

First-parent candidate-only commit events as of 2026-11-01 07:24:58 MYT: last 3 days, 44 open-to-checked, 52 added checked, 0 reopened, 4 checked deleted (net +92 checked); last 7 days, 57 open-to-checked, 52 added checked, 0 reopened, 4 checked deleted (net +105 checked). The four deleted checked rows are Spec 026 T043–T046, removed in `10441a4c1`. Event counts and endpoint counts differ when rows were added, checked later, or deleted.

`docs/agentic/bus/TASK_LEDGER.generated.md` and the frozen `cross-spec-open-tasks.md` describe a broader snapshot with 364 open references; do not add those references again to the table above or treat them all as confirmed incomplete.

To reproduce, enumerate changed files with `git diff --name-only 9a387626e a47a21388 -- 'specs/*/tasks.md'`, compare literal checkbox rows from `git show REF:PATH` by task ID plus occurrence, and inspect candidate-only first-parent changes after 2026-10-29 / 2026-10-25 07:24:58 +08:00. Reconcile later changes and all uncommitted work separately.
