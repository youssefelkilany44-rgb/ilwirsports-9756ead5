# 021 Phase B — focused gate (converge pass, 2026-10-18)

Scope: every test file named in tasks.md T002–T064 that exists in the tree (59 files, including the new T067/T068 and
T049 guard files and the sibling suites those changes touch). Run serially: one vitest process, `--maxWorkers=1`,
`--project unit`. Machine: Windows 11, 39 GB RAM.

| Run | Command / environment | Result | Exit |
|---|---|---|---|
| G1 | vitest, 59 files, PATH without git | 57 files passed, 2 failed; 9 failed tests, all `git ENOENT` in `021-ci-guard-markers` (4) and `021-version-branch` (5). Environmental: the child process had no `git` on PATH. Not a product failure. | 1 |
| G2 | vitest, 59 files, PATH with `D:\workbuddy\WorkBuddyAI\resources\vendor\PortableGit\cmd` | **59 of 59 files passed, 455 of 455 tests passed** (232 s) | 0 |
| T-1 | `node node_modules/typescript/lib/tsc.js --noEmit`, NODE_OPTIONS=--max-old-space-size=4096 | 2 errors (store-manage-product-media.ts handler return type; product-authority.server.ts diff cast). Both fixed. | 2 |
| T-2 | same, after the fixes | no diagnostics | 0 |
| T-3 | same, captured exit code (final) | no diagnostics, stdout empty | **0** |

Logs: scratchpad only (`gate2-vitest.log`, `gate3-tsc-exit.txt`). Not committed.

## Named by tasks.md but not yet written (their tasks stay open)

These names are in tasks.md and do not exist in the tree. They are not counted as passing.

- Journey and admin: `admin-journey-access-audit-021`, `admin-journey-global-cursor-021`, `admin-journey-provenance-021`,
  `admin-journey-sheet-021`, `admin-release-contract-021` (T033–T037).
- MCP store: `mcp-store-gap-closure-021` (T047), `mcp-store-packages-021` (T044, blocked), `mcp-store-registry-021` (T045),
  `mcp-store-upload-grant-021` (T043).
- Store buyer and membership: `store-buyer-release-contract`, `store-buyer-view-states` (T053, T055),
  `membership-boost-view-states-021` (T052), `membership-arrival-truth-021` (T049, not defined in the task).
- Public, sessions and worship: `026-worship-root-loaders`, `026-worship-write-boundary`, `021-public-stats-cache`,
  `021-sessions-radius-races`, `021-sessions-radius-recovery` (names are present under different extensions or
  are not yet written; checked on disk).
- VER characterization (T060–T063): `021-ver-sessions-*`, `021-ver-clubs-*`, `021-ver-flex-*`, `021-ver-team-*` exist
  for the items already characterized; the remaining items are open.

## Not part of this gate, observed

- `015-honest-signals.test.tsx`: 2 failing tests in the T081 "zero reviews invite" block (`RatingSummary` from
  `src/components/store/ProductDetail.tsx`). This pass did not touch that component or that test. Not verified against
  HEAD in this pass.

## Honest status

T065 requires every named file to run serially and tsc to pass. The files that exist are green (G2 and T-3). The
named files that do not exist yet belong to open tasks, so T065 stays open.
