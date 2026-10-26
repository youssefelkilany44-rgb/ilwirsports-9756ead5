# Open checkboxes across specs (counted 2026-10-26 from `specs/*/tasks.md`)

**Unchecked does not mean not done.** Since spec 021, much work was recorded in append-only progress tables
(e.g. `specs/022-launch-exit-control-and-growth/tasks.md` continuation table, `docs/agentic/bus/C4_PROGRESS.md`)
instead of ticking boxes. Before building anything from this list, check the code and the progress tables: if it
is done, tick the box with the SHA; if not, keep it open with a one-line reason.

| Spec | Open | Done |
|---|---|---|
| 023-session-lineup-and-clarity (ACTIVE) | 7 | 20 (of 27) |
| 022-launch-exit-control-and-growth | 191 | 141 — mostly stale; Phase C is closed except C5 marketing email (spec 023 T27) |
| 007-launch-readiness-programme | 43 | 46 |
| 004-ilwir-experience-expansion | 55 | 151 |
| 006-store-commerce-operations | 36 | 85 |
| 012-final-release-convergence | 19 | 47 |
| 020-release-journey-closure | 11 | 25 |
| 009-admin-operating-surface | 10 | 30 |
| tier-ranker | 10 | 0 |
| 011-store-cutover | 8 | 35 |
| 001-connected-competition-platform | 6 | 150 |
| 018-phase-d-v4-remediation | 5 | 36 |
| 005-mcp-staff-operations | 3 | 32 |
| 003-competition-operations | 2 | 35 |
| supabase-env-hotfix | 2 | 12 |
| 002-club-chat, 008, 019, club-page-rebuild | 1 each | — |

Order of attention: 023 (active) → reconcile 022 boxes (docs-only pass, cheap) → store specs 006/011 (owner wants
the store future-proof) → the rest as a docs reconciliation pass. Phase D (live testing) has NOT started and comes
after 023.

Reconciled 2026-10-26 (docs-only pass over specs 001, 003, 004, 005, 006, 007, 009, 011, 012, 018, 020, 023): 15 boxes ticked with commit evidence (14 in 023, 1 in 011); 6 already-ticked 023 lines given their SHA; every other open box annotated `— open: <reason>`. 022 and the other rows above were not reconciled in this pass. Spec 023 T05, T15, T21, T23, T25, T26, T27 stay open per PROGRESS.md; 018 T032-T034 stay open because the converge note is contradictory.
