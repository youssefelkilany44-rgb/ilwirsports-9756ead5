# A3 verify lane — baseline (spec 007 T003/T004 evidence)

Recorded: 2026-09-04, session on branch `feat/agent3-verification` @ `932cc017f`.
Every later `live` claim in this lane must name the deployed SHA below. GIT ≠ LIVE.

## T004 — deployed SHA (measured, not cited)

- Command: `curl -s https://ilwirsports.app/version.json`
- `build`: `9b390be1a3676aeb3b4cdc7d320644ce7ca4cad1` (short: `9b390be1a`)
- `timestamp`: `1788489473`, `branch`: `__orphan__`
- Cross-check: the S-W01/S-W02 sweep this session froze the same SHA (`9b390be1a`)
  from /version.json at run start and stamped it on all 25 rows — two independent
  reads agree.

## T001/T002 — lane worktrees (verified-path, literal command superseded)

- Literal task text (`git worktree add ../ilwir-007-customer|admin -b feat/007-*`
  at base `8bc19ffc2`) is stale: the programme has moved on and the lanes exist
  under successor names/bases. Per the task's own verified-path ("expect
  `8bc19ffc2` or a recorded successor base"), the successor state is:
- `git worktree list` (from `ilwir-a3-verify`):
  - `workspace-move-recovery @ 7fae76484 [converge-r6]`
  - `ilwir-a1-customer @ 3288bf188 [feat/agent1-customer-lane]` — status clean
  - `ilwir-a2-admin @ f09165801 [feat/agent2-admin-lane]` — status clean
  - `ilwir-a3-verify @ 932cc017f [feat/agent3-verification]` (this lane)
  - `ilwir-a4-experience-lane @ 56883fd75 [feat/agent4-experience-lane]`
- A1 HEAD: `3288bf188 feat(customer): club one-way door (S-X19..S-X23, S-X06..S-X08)`.
  A2 HEAD: `f09165801 feat(admin): store admin 25-route sweep, S-X20, refund rail`.
- Isolation invariant holds: customer/admin/verify/experience each on its own
  worktree+branch. No new worktrees created — creating `../ilwir-007-*` at the
  old base would fork stale duplicates.
- Boxes T001/T002 left unticked for the orchestrator: the literal path
  (`../ilwir-007-customer`) does not exist; the intent is satisfied by successors.

## T003 — baseline gate (measured 2026-09-04, this branch @ `178d7b9fe`)

- `npx vitest run --project unit`: **5134 passed / 2 failed / 180 skipped**
  (575 files). `./node_modules/.bin/tsc --noEmit --pretty false`: **exit 0**.
- Failure 1 (identified, PRE-EXISTING at HEAD — not caused by working-tree WIP):
  `src/test/admin-91-tabs-denied-side.test.ts` expects
  `evidence/denied-side.md` to contain `Total rows in matrix: **91**`; the
  string is in NEITHER the HEAD version NOR the working-tree version (both
  grepped, count 0). The test encodes a matrix format the evidence writer never
  produced. Left red on purpose — weakening the assertion to match the thinner
  file would be exactly the forbidden "fix by weakening the test". Regenerating
  the 91-row denied-side matrix is 009 depth-lane work (live member-token
  probe); flagged to orchestrator, not done here. No src/ or evidence edits made.
- Failure 2 (resolved as flaky non-repro): the JSON re-run
  (`test-results/a3-failhunt-2026-09-04.json`, committed) shows
  **numFailedTests: 1 of 5316** — only the denied-side test above. The second
  failure from the earlier run passed on retry and was not named by either
  reporter output; it is recorded as an unidentified flake, not as a fix.
  If it recurs, the JSON artifact gives the per-file baseline to diff against.
- Boxes T001–T004 stay unticked: T003's expected 0 failures is not met (1
  persistent pre-existing failure owned by the 009 depth lane).
- NOT the `build-version-emitter` bash issue (this shell has bash; those tests
  passed).
