# 021 Phase B — focused gate (2026-10-19 checkpoint)

Scope: the 83 test files that exist from the named list in tasks.md, plus every suite this pass touched: T040, T043,
T044, T045, T047, T049, T069 and the membership copy work. Run serially: one vitest process, `--maxWorkers=1`,
`--project unit`, PortableGit on PATH.

| Run | Result | Exit |
|---|---|---|
| G-A, full serial run (83 files) | **81 of 83 files passed; 754 of 754 tests passed** (306 s) | 1 (see below) |
| G-A rerun of the 2 files that failed to load: `021-version-branch`, `021-ci-guard-markers` | **2 of 2 files, 11 of 11 tests passed**. Run with `--testTimeout=120000 --hookTimeout=120000`. | 0 |
| tsc: `node node_modules/typescript/lib/tsc.js --noEmit`, NODE_OPTIONS=--max-old-space-size=4096, exit code captured | no diagnostics | **0** |

Combined: 83 of 83 files, 765 tests.

## Why the 2 files failed in G-A, and what changed

Both files create and remove git worktrees in `afterAll`. In G-A, `tsc` ran concurrently with the vitest run, and
the worker was starved. Both files then hit the default 10 s hook timeout (`Hook timed out in 10000ms`) and the worker
reported `Timeout calling "onTaskUpdate"`. Run alone, both pass. This is load, not product behaviour. The rerun raised
the hook and test timeouts for those two files only. I did not change the test assertions. The gate for the next
checkpoint should run `tsc` after the vitest run, not beside it.

## Not in this gate

- Suites named in tasks.md that are not yet written belong to the open tasks: the ADM journey (T033–T037), the
  VER characterization (T060–T063) and their report (T064), the buyer and membership state suites (T052, T053, T055),
  and the aggregate and pager suites (T029, T030, T031). They are listed in `phase-b-gate.md`.

## Honest status

T065 requires every named file to run and tsc to pass. The files that exist are green (G-A and the rerun) and tsc is
clean. Named files for the open tasks do not exist, so T065 stays open.
