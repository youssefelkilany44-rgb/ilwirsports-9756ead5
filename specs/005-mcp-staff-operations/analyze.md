# 005 Analyze — cross-artifact consistency report

**Run**: 2026-09-02 · **Mode**: read-only analysis of `spec.md`, `plan.md`,
`tasks.md` against `.specify/memory/constitution.md` v1.2.0.
**Stage**: after `/spec-tasks`, before `/spec-implement`.

## Findings

| ID | Category | Severity | Location | Summary | Recommendation |
|---|---|---|---|---|---|
| B1 | Traceability | **MEDIUM** | `tasks.md` | Only 2 of 6 FR ids are cited by id; the rest are covered by description and file path | Annotate task lines with their FR id |
| B2 | Underspecification | **LOW** | `tasks.md` T022 | "Wire the existing audit helper into every store write tool" does not name the helper's function | Name it once T021 has read `_admin-audit.ts` |
| B3 | Coverage | **NONE** | — | All 6 requirements have tasks; verified semantically, see below | — |
| B4 | Constitution | **NONE** | — | No MUST violated; Principle IX is actively honoured by the blocked-task section | — |
| B5 | Terminology | **NONE** | — | No drift; "staff" is defined once against `is_staff()` | — |

## Coverage summary — verified semantically, not by id

B1 means id-based coverage checking gives a false negative, so each requirement
was checked against the task text directly:

| Requirement | Tasks | Verified how |
|---|---|---|
| FR-M01 staff guard | T003–T008 | 7 task lines mention `requireStaff` |
| FR-M02 `requireAdmin` unchanged | T017 + tsc gate | 5 mentions; T017 pins the five withheld tools |
| FR-M03 `get_my_progress` XP fix | T009–T013 | 4 mentions of the file |
| FR-M04 refuse before querying | T019–T020 | 3 mentions of the early-return ordering |
| FR-M05 staff writes audited | T021–T023 | 5 mentions |
| FR-M06 matrix cannot drift | T024–T025 | 4 mentions |

**No uncovered requirement.** Every FR has at least three task lines.

## Constitution alignment

- **Principle IX (shipped means reachable)** is doing real work here. T028–T031
  are marked BLOCKED rather than written speculatively, because zero competition
  tools exist to guard — building the interface before the behaviour is exactly
  what IX forbids. This is correct and should not be "unblocked" for velocity.
- **Principle V (fail closed)** — `requireStaff` returns `role_check_failed` on
  an RPC error and never `ok:true`; T008 pins that as a test.
- **Principle III (RLS is the boundary)** — the feature adds no migration and no
  database privilege. It routes roles the database already grants.
- **Principle VI (owner-gated)** — T032–T034 are separated, not assumed.

## Notable design decision, re-confirmed

`requireStaff` takes an explicit role **list** rather than encoding a hierarchy.
This is correct under both possible answers to clarify Q2 (whether `has_role` is
exact-match), which cannot be resolved from this repository because `has_role`
has no `CREATE` in `supabase/migrations/`. A hierarchy would be a guess that
silently locks out `super_admin` if wrong. Do not "simplify" it into an
inheritance check.

## Blockers before `/spec-implement`

**None.** All 27 implementable tasks proceed under the PROPOSED clarify answers.
Move 2 (the `get_my_progress` XP fix, T009–T013) has no dependencies and repairs
a live user-facing falsehood — it is the MVP and should ship first.

## Still owner-gated

T032 `has_role` body · T033 the `anon` grant decision · T034 role holders.
Without T034 there is no `store_manager` account, so US1 can be implemented and
unit-tested but not verified live.
