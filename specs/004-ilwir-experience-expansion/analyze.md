# 004 Analyze — cross-artifact consistency report

**Run**: 2026-09-02 · **Mode**: read-only analysis of `spec.md`, `plan.md`,
`tasks.md` against `.specify/memory/constitution.md` v1.2.0.
**Stage**: after `/spec-tasks`, before `/spec-implement`. Converge runs later,
after implementation.

## Findings

| ID | Category | Severity | Location | Summary | Recommendation |
|---|---|---|---|---|---|
| A1 | Coverage gap | **CRITICAL** | `flow-audit.md`, `clarify.md` | Six requirements (FR-E72…FR-E77) exist outside `spec.md` and have **zero tasks** | Fold into `spec.md` §7 and add tasks — done in this pass, see below |
| A2 | Coverage gap | **CRITICAL** | Agent 2 report | **FR-E73 and FR-E74 exist in no file at all** — raised in a chat report only | Captured in `spec.md` §7 this pass, or they are lost |
| A3 | Completion signal | **HIGH** | `tasks.md` | 0 of 104 boxes ticked while real work shipped; 001 shows 0 of 122 | Tick the box in the same commit as the work (clarify Q5) |
| A4 | Traceability | **MEDIUM** | `tasks.md` | Tasks cite file paths, not FR ids — 2 of 20 sampled FRs are referenced by id | Annotate tasks with the FR they satisfy so coverage is mechanically checkable |
| A5 | Terminology | **NONE** | — | No "Ladder"-as-product drift in any 004 artifact | — |
| A6 | Constitution | **NONE** | — | No MUST violated. §3 four-score taxonomy is stated as binding and the Q1 decision reinforces it | — |

**A4 is a measurement caveat, not 18 uncovered requirements.** Coverage was
checked semantically as well: the work exists, the task lines just do not cite
the requirement id. That is why A4 is MEDIUM and A1/A2 are CRITICAL — A1/A2 are
real absence, A4 is unverifiable presence.

## The six orphaned requirements

Raised after `tasks.md` was authored, so none had a home. Now recorded in
`spec.md` §7 and tasked.

| ID | Source | Severity | What |
|---|---|---|---|
| FR-E72 | flow audit T133 | HIGH | `host-ops.functions.ts:755` discards the error on the refund status write — a failed refund reports `ok:true` |
| FR-E73 | Agent 2 T131 | MEDIUM | Public profile no-show count is always 0: `profile-full.functions.ts:91` tests `status === "no_show"`, but that value is not in the `participant_status` enum |
| FR-E74 | Agent 2 T132 | MEDIUM | `recurrence_rule` is stored and displayed but **no scheduler generates occurrences** — recurring sessions are a badge, not a feature |
| FR-E75 | Agent 2 T136 | HIGH | `tournaments.functions.ts:140` deletes a team with an unchecked raw `delete()`, leaving orphaned `tournament_matches` references and no bye advancement |
| FR-E76 | Owner Q1 rule 6 | HIGH | Reconciliation test proving no future Honours event mints Reward Points or a `boost_bonus` companion |
| FR-E77 | Owner Q1 rule 5 | MEDIUM | Honours awards must be idempotent on a stable key and carry explaining metadata |

FR-E73 and FR-E74 are the ones that would have been lost. Both are real, both
are cited, and neither was written to disk by the agent that found them. A
finding that lives only in a chat report is not a finding the project owns.

## Coverage summary

| Requirement group | Has tasks? | Notes |
|---|---|---|
| FR-E01…FR-E71 | Yes | 104 tasks across 11 phases; traceability by description (A4) |
| FR-E72…FR-E77 | **Now yes** | T158–T165 added this pass |
| Owner Q1 cutover rules 1–6 | Yes | Rules 1–2 → T041 (now unblocked); rule 6 → FR-E76 |

## Constitution alignment

No MUST is violated. Two principles are actively load-bearing here and both hold:

- **V (fail closed, no fabrication)** — FR-E72 and FR-E73 are both violations
  *found in the codebase*, now requirements. The spec itself does not fabricate.
- **XIII (staff own official competition)** — season close remains staff-gated
  with automation-first behaviour, unchanged by the Q1 decision.

The Q1 decision strengthens §3: the cutover rules make the four-score separation
enforceable rather than merely stated, and FR-E76 turns it into a standing test.

## Blockers before `/spec-implement`

**None remain.** T041 was the only CRITICAL blocker and the owner's Q1 decision
released it. Note for whoever implements T041: rule 1 requires **two** guards,
not one — excluding `flex_honours` from `trg_xp_to_reward_points` still leaves
`xp_events_apply_boost` writing a `boost_bonus` companion row that mints on its
own. Fixing only the mint trigger makes rule 1 half true.

## Still owner-gated

- ~~M4 (`wizard_drafts`) is not applied~~ — **CORRECTED 2026-09-02: it IS applied.**
  It was Step 5 of the six files the owner ran. Re-probed with controls:
  `wizard_drafts` returns `42501` (exists, anon denied) while a table that truly
  does not exist returns `PGRST205`, and a missing *column* returns `42703`.
  001 Phase 8's T123–T131 are therefore **UNBLOCKED**. `types.ts` regeneration is
  still owed — it currently contains zero occurrences of `wizard_drafts`.
- `20260902010000` (flex club representation) applied on the owner's re-run:
  `flex_players.representation_status` resolves (`42501`, not `42703`) and
  `flex_club_representation_requests` exists.
- T032/T050 360px browser check — needs the owner's browser.
- 004 N1–N9 migrations.
