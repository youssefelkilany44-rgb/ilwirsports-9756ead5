# 012 — Task-count reconciliation (2026-09-16)

**Status:** authoritative bookkeeping record for the Phase-B implementation branch.
**Scope:** counting/summary only. No task bodies, `[x]` states, evidence, or
Specs 001–011 are modified by this file.

## The discrepancy

- Canonical `specs/012-final-release-convergence/tasks.md` summary states
  **56 tasks = 54 authored + T077 + T078**. (Read in full @ blob
  `0f6719a35d7bbed4262b65faebb2624805e5952c`; last ID present is **T078**; there
  is **no T079**.)
- The additive file
  `specs/012-final-release-convergence/tasks-phase-8-session-reliability.md`
  defines **T080–T089 = 10 tasks**.
- `/speckit.implement` consumes canonical `tasks.md`; Phase 8 currently lives in
  the additive file only.

## Reconciled result

| Bucket | IDs | Count |
|---|---|---|
| Canonical authored + appended | T001–T078 (incl. T077, T078) | 56 |
| Phase 8 (session reliability) | T080–T089 | 10 |
| **Integrated total** | | **66** |
| Phases | Phases 1–8 (canonical) + Phase 8 session-reliability wave | **9** |

**Collision check:** none. Canonical stops at T078; Phase 8 starts at T080. The
gap at T079 is intentional and unused.

**A prior Phase-A handoff note said `SPEC_012_TASK_COUNT=65` — that was wrong**
(it missed T078). The correct integrated total is **66**.

## Phase-8 strict execution order (preserved)

```
T080 -> T081 -> { T082, T083, T084, T085, T086 } -> T087 -> T088 -> T089
```

Only T086 is marked `[P]` (parallel-eligible) within the fan-out set.

## Phase-8 progress on this branch (implement/spec-kit-phase-b-2026-09-16)

| Task | State | Evidence |
|---|---|---|
| T080 | DONE (source half) / OG-8 for browser repro | `evidence/session-detail/T080-error-contract.md` |
| T081 | DONE, logic-verified (isolated) | `src/lib/session-detail-state.ts`, `src/test/session-detail-state.test.ts`, isolated tsc+assert run |
| T082 | NOT STARTED (route wiring) | needs local tsc/build gate before commit |
| T083–T089 | NOT STARTED | blocked on T082 |

## What is deliberately NOT done here

The in-place edit of the canonical `tasks.md` summary line
(`56 tasks / 8 phases` → `66 tasks / 9 phases`, plus a “Phase 8: T080–T089” row)
is **deferred to an owner-gated micro-edit**. A blind full-file replacement of
the 37KB canonical release contract cannot be validated in this environment (no
markdown-lint/CI). This cross-linked record is the source of truth for the count
until that edit is made with a gate available.
