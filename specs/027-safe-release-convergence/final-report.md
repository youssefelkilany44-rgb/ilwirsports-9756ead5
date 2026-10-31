# Spec 027 — Safe release convergence: final report

Worktree `w-ms-1028`, branch `work/ms-1028`, baseline `a19798752`, 2026-10-30.

**Nothing was pushed, deployed, migrated, published or sent to the Lovable agent. No live MCP
call was made. No live database was read or written.**

## DID

- Delivered US1: a session creation that waits for a persisted UUID, a delayed/unknown outcome
  model, a recovery panel with "Keep waiting" and "Check my sessions", no automatic retry, and a
  fix for a real stale-draft bug (the 350 ms draft debounce rewrote the draft after a successful
  create).
- Delivered US2: host-controlled per-team bench through the existing
  `session_lineup_settings.position_limits.SUB` (no column, no migration), an atomic refusal below
  occupied substitutes, realtime participant/lineup invalidation with reconnect and visibility
  reconciliation, and failure-aware lineup reads.
- Delivered US3: audited payment and notification integrity; **no application change** because no
  defect was proven. 16 negative controls now pin the existing guards.
- Delivered US4: a strict marketplace export — source-backed rows only, structured rejections,
  selection-aware scope, digital products excluded and reported, `templateStatus: provisional`.
- Delivered US5: `bench_per_team` in the assistant's `host_set_lineup` through the same preview →
  confirmation → `saveLineupSettings` path; a 13-case confirmation matrix; review/story link
  consistency tests; a 150-tool authority audit and a session action matrix. No guard was changed
  because none was proven wrong.
- Delivered US6: a failure-aware story read (`failed` is not `absent`), the automatic story link in
  the recap with five honest states, removal of the admin-only "Turn into article" action, and
  focused tests for directions, Matchday, Qibla, share links and profile destinations.
- Repaired two neighbouring suites whose `@tanstack/react-start` mocks lacked `createMiddleware`
  (test-only).

## EVIDENCE

| Gate | Result |
|---|---|
| Spec 027 suites | 11 files, 142 tests, 0 failed |
| 027 + 023 + 026 suites | 120 files, 1,341 tests, 0 failed |
| TypeScript | `tsc --noEmit` exit 0 (8 GiB heap) |
| Production build | exit 0, client built in 1m 51s, Nitro `.output/nitro.json` |
| Repo-wide lint | **red**: 55,396 pre-existing errors; the six new files lint clean |
| Task rows | 55 total after convergence: 48 done, 7 open |

Evidence files: `us1-session-creation.md`, `us2-lineup-realtime.md`, `us3-payment-notifications.md`,
`payment-notification-matrix.md`, `us4-marketplace-export.md`, `marketplace-templates.md` (BLOCKED),
`mcp-role-matrix.md`, `us5-assistant-actions.md`, `session-polish-matrix.md`, `us6-links.md`,
`us6-rendered-acceptance.md` (PARTIAL/BLOCKED), `local-gates.md`, `external-blockers.md`
(13 named files; the directory holds 17 including the earlier plan-stage evidence).

## FAILED

- Repo-wide `npm run lint` fails on pre-existing debt. The new files pass on their own; the
  modified files keep the `no-explicit-any` errors they already had.
- Five pre-existing MCP tests failed at HEAD (helper count, two stale source assertions in
  `mcp-premium-017`, one incomplete `_admin` mock in `mcp-feed-read-errors`). **Repaired 2026-10-30**
  (C-T06): 26/26 in the three files, and the full `mcp` batch is 98/99 files, 883/884 tests.
- `022-sm-session-mcp-matrix.test.ts` failed once in one parallel batch and passed alone and in the
  next batch. A flake, not claimed as a pass.
- Rendered run 2026-10-30 (T045 local half): eight routes at `375x812x3` with reduced motion, 0
  product overflow on the populated session detail. The populated **recap** could not render —
  `.env` has no `SUPABASE_SERVICE_ROLE_KEY`, so `supabaseAdmin` throws and the route boundary
  replaces the page (blocker #11).

## BLOCKED

- Live MCP registration, live schema probe, migrations, sandbox webhook, marketplace workbooks,
  second account, devices, deployed build identity, TestSprite staging URL. One owner action per
  row in `evidence/external-blockers.md`.

## NOT DONE

- T038: the local half is done (7 suites, 142 tests); the rendered browser-versus-assistant bench
  confirmation is not.
- T045: the rendered sweep and 375px overflow measurements are done; the populated recap is not
  (blocker #11). No populated screenshot.
- C-T01..C-T05: open. C-T06 is done.
- No commit, push or deploy of this work.
- Phase D has not started.

## NEXT

1. Owner provides the external prerequisites (blockers 1–5 first: MCP/database access, marketplace
   workbooks, sandbox webhook, second account, deployed SHA), plus blocker #11
   (`SUPABASE_SERVICE_ROLE_KEY`) for local populated renders.
2. Deploy, then confirm `/version.json` equals the pushed SHA.
3. Run T038's browser-versus-assistant confirmation and T045's rendered acceptance on that build.
4. Close C-T01..C-T05, then Phase D.

## SKILLS TABLE

| Skill | Invoked how | What it changed |
|---|---|---|
| `spec-converge` (repo-local `.claude/skills/spec-converge`) | Read `SKILL.md` and executed its append-only procedure against `spec.md`/`plan.md`/`tasks.md` and the present code | Appended `## Phase 10: Convergence` with C-T01..C-T06; nothing above was rewritten |

No other skill was loaded in this session. The earlier specify/clarify/plan/tasks/analyze stages
were completed in previous sessions and are recorded in `spec.md`, `plan.md`, `tasks.md` and
`analysis.md`.

## Phase D

**Phase D remains blocked.** It starts only when the deployed production `/version.json` equals the
pushed SHA. Nothing in this worktree was pushed, so there is no SHA to compare and no deployment
claim to make.

## Self-score

**7/10.** The source and local evidence is complete for US1–US6 and every unproven row is labelled
rather than ticked. Points are withheld for the rendered journeys, the live assistant check, the
repo-wide lint gate and the five pre-existing MCP failures.
