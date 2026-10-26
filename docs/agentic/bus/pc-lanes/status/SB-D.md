# SB-D status (Host Move UI on the pitch, SB-23)

## Recon (facts)
- Server refuses an occupied target with SLOT_TAKEN (`_place_lineup_spot`, migration 20261026130000 lines ~150-190). No swap exists. UI disables occupied targets; no swap preview.
- `LineupView.canEdit` = host OR admin (`actorCanEdit`, lineup.server.ts:155). Server re-checks via requireHostOrAdmin.
- No ended/status field on LineupView. Server returns SESSION_ENDED; UI maps that code.
- PremiumSheet: role=dialog + aria-modal, no Escape handler, no focus trap. HostMoveSheet adds its own.
- SessionLineupBlock props: sessionId, viewerId, canPick, onPick, onPickYourSpot. Route file (sessions.$sessionId.tsx:1650) unchanged: canEdit comes from the view.
- sessions-lineup.ts = 648 lines (cap 700). New copy goes in domains/sessions-lineup-host.ts.

## Task log
(append below)

### Task 1: host move UI (done)
- Files: LineupPitch.tsx (onHostTap, Move button), HostMoveSheet.tsx (new dialog), SessionLineupBlock.tsx (canEdit gate), i18n-domain-resources.ts, domains/sessions-lineup-host.ts (new, 7 locales), test 023-host-move-ui.test.tsx (new, 8 tests).
- Tests: `npx vitest run --project unit --minWorkers=1 --maxWorkers=1 src/test/023-host-move-ui.test.tsx` = 8 passed. Lineup suites 023-lineup-pitch, 023-lineup-server, 023-mcp-lineup, 023-wizard-lineup = all pass (Test Files passed each). session-core-contract.test.ts = passed.
- Negative control: removed the `onHostTap &&` gate (mutated to `(onHostTap || true)`), test "no onHostTap -> no Move" went red. Restored; `onHostTap && (` count = 1.
- Eslint --fix on 6 changed files: 0 errors (3 pre-existing warnings in SessionLineupBlock). `git diff --check` clean.
- Design: occupied targets are disabled; server has no swap (SLOT_TAKEN). Ended session shows SESSION_ENDED copy.

### BLOCKED
- `node scripts/verify-session-core-contract.cjs` cannot run: `@electric-sql/pglite` not installed in this worktree; install forbidden by lane. Vitest contract suite passes instead.
- tsc / build not run (lane forbids; coordinator runs).

### NEXT
- Coordinator: `npx tsc --noEmit` (shared types: LineupPitch props), and manual 375px check.
- UNVERIFIED — 7-locale copy drafted, needs native pass.
