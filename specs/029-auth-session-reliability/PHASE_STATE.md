# Spec 029 phase state

## Current

- phase: B
- status: running
- branch: `codex/029-auth-session-reliability`
- base_sha: `961cde4b3455cd320bb9c9fc33a5327527abeb7c` — GitHub main and Lovable editor observed matching on 2026-11-05; refresh before integration.
- pushed_sha: none for Spec 029.
- live_sha: UNVERIFIED — the public version file reported `build: unknown`.
- A progress: discovery, specification, clarification, coordinator-authored plan/design and tasks are recorded. An independent MAP-worker review requested three revisions (MAP handoff, bounded auth recovery and release authorization wording); those were incorporated and the revised plan was approved. Its reviewer-owned requirements checklist is 14/14, and the final task list has 28 unique tasks mapping all 12 FRs. Phase B may start; the cross-spec 028 worker ownership remains in force.
- Planning provenance: the configured Fable planner MCP was unavailable; the owner subsequently directed the coordinator to write the plan directly. No Fable plan or approval is claimed.
- Spec Kit: `specify self check` reported installed CLI 0.16.4 and could not check latest because it was offline or timed out. Official releases showed Spec Kit 1.3.0; no upgrade was performed.
- Existing dependency: Spec 028 remains open; preserve its uncommitted integration handoff/ledger and the map and capacity worker worktrees.
- Production SQL, push, Publish and Phase D: not performed in this intake.

## Open priorities

| Priority | Finding | Evidence | Next |
|---|---|---|---|
| P0 | Preview-auth A-B-A guard removed by newer bot commit | On base 961cde4b3, 4 tests failed; sibling Spec 028 integration restored the guard as local commit 2f6493083 and 15/15 passed | Preserve that repair during integration; deployed preview remains unverified |
| P0 | Private invitation can be included in authentication analytics | Source path passes the redirect, including its query, into analytics persistence | Add a synthetic privacy regression and repair the event; do not inspect real tokens |
| P0 | Verified account remains on login with “Redirecting” in owner screenshots | Screenshot only; exact cause not established | Trace and reproduce on real auth and callback paths; do not blame preview storage without proof |
| P1 | Session chat can remain pending when an insert or retry rejects | Source-confirmed error path; screenshot shows “SENDING” | Extend existing Spec 028 T070 with safe failure, uncertainty and dedupe cases |
| P0 | Chat INSERT policy can authorize host/admin rows with a different author ID | Live policy definition has host/admin OR branches outside `user_id = auth.uid()`; authenticated INSERT on `user_id` is granted; no author-binding trigger was present | T032: trace legitimate writes and prove a forward-only RLS correction with isolated role tests; UPDATE relocation is a separate unverified risk |
| P1 | Keyboard/action bar gap | Screenshot plus shared web/native inset sources; device root cause unverified | Reproduce and measure affected browser/native geometry |
| P1 | Generic session error | Screenshot and redacted error groups; no exact cause identified | Reproduce, inspect permitted redacted diagnostics, reuse existing boundaries |
| P1 | MCP per-product rail tool discoverability | Registered in repository source but not present in this session's connected tool catalogue | Compare server and connector discovery, role permissions and runtime behavior |
| P1 | Spec 028 map/AQI, prayer and capacity | Uncommitted worker worktrees; capacity SQL unverified | Resume and review the existing work, not a second implementation |

## History

- 2026-11-05: Phase 0/Phase A intake started in a separate worktree. The canonical task ledger has non-claimable discovery rows S029-01 through S029-07. No application code, SQL, or production state changed.
- 2026-11-05: `spec-clarify` reviewed the draft and existing owner decisions; zero new questions were needed. Functional scope, user roles, core journeys and privacy boundaries are specified. Exact database/idempotency design, provider configuration, connector tool mapping, measurable availability targets and deployment proof remain planning or runtime-evidence work. Checklist: 6/6 before and after. The configured Fable planning server returned `unknown MCP server 'fable-advisor-python'`; no plan or task file was fabricated.
- 2026-11-05: The owner instructed the coordinator to plan directly. Coordinator authored the planning artifacts and generated 26 uniquely numbered tasks; T032 was added after live policy metadata review, for 27 current tasks. The separate `checklists/reliability.md` has 14 unchecked reviewer-owned criteria. A preliminary `spec-analyze` pass found 12/12 explicit FR IDs represented; this count is traceability, not proof of quality or completion. Independent review remains required. No new 029 implementation lane was opened.
- 2026-11-05: Independent review returned PLAN_REVISE, then PLAN_APPROVED after the coordinator added T024 for the 028 MAP handoff, specified the active-page 20-second auth recovery state, and scoped Publish authority to this reviewed release. The reviewer completed 14/14 requirements-quality items. Final read-only analysis: 28 unique tasks, 12/12 FR IDs referenced, no unresolved critical artifact/ownership finding. Phase B begins with T001–T002 complete; provider, database and deployed proof remain open.

## Preliminary coverage and analysis

| Requirement | Tasks | Scope |
|---|---|---|
| FR-001 | T011, T014, T064 | Login recovery and provider proof |
| FR-002 | T012, T014, T021 | Safe destination and invitations |
| FR-003 | T010, T012, T061 | Token privacy and review |
| FR-004 | T013, T061 | Existing preview guard |
| FR-005 | T020, T021, T032 | Session availability and role access |
| FR-006 | T030–T032 | Chat delivery, retry and author integrity |
| FR-007 | T040, T041 | Keyboard and mobile evidence |
| FR-008 | T023, T032, T050–T053 | Session/chat authority and store MCP parity |
| FR-009 | T051, T052, T054 | Payment authority and sandbox separation |
| FR-010 | T030, T031, T060 | Realtime recovery |
| FR-011 | T022–T024, T030, T054, T060, T062, T065 | Existing 028 work and migration reconciliation |
| FR-012 | T014, T041, T060–T065 | Evidence, release and deployed verification |

Findings: independent requirements review is complete; real provider configuration, role-specific runtime behavior, mobile geometry, migration concurrency and the deployed SHA remain unverified. No constitution exception is proposed. Checklist markers describe requirements quality, not implemented work. This analysis was read-only; this state update records its result separately.

NEXT: claim an eligible task from `specs/029-auth-session-reliability/tasks.md`, beginning with AUTH privacy/recovery, while preserving the active 028 MAP, CAPACITY and CHAT owners. Use `PROMPT_PHASE_A.md` only for its retained context and release rules.

## 2026-11-05 — Phase B closure

24 of 28 tasks are closed. T062 completed: all three pending migrations (`20261104090000`, `20261104110000`, `20261105120000`) are applied to production and tracked, each applied at `lock_timeout = 8s` after the platform's idle-in-transaction sessions cleared, with independent `pg_proc`/`pg_trigger`/ACL readback. The chat author-binding trigger is live and enabled, and its function ACL is `postgres` only.

T063: pushed `961cde4b3..96e271861` fast-forward after `PRE-PUSH GUARD: OK`; GitHub main, the Lovable editor and local HEAD all report `96e271861`; Publish was initiated. T014 and T064 remain open until the deployed SHA is confirmed and the 26-case matrix runs against it. T065 is recorded here and in `HANDOFF.md` and the bus.
