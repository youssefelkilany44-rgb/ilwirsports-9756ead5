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

---

# 2026-10-19 final gate (T065) — 67 / 67 green

Branch `fix/017-launch-blockers`, HEAD `07d1ffa3a` plus the T065/T066 commit. Not pushed, not published.

## Method

Every test file named in `tasks.md` T002–T064 was run **serially, one vitest process at a time**
(`node node_modules/vitest/vitest.mjs run <file> --root . --project unit --pool=threads --maxWorkers=1`),
each exit code recorded. The list was derived from `tasks.md` itself (backticked `src/test/...`
paths plus the `021-ver-*` wildcard families), then resolved to the extension that exists on disk.
Then `tsc --noEmit` with the direct installed compiler — no build.

## Result

| Measure | Value |
|---|---|
| Named files | 70 |
| Resolved to an existing file | 67 |
| Named but absent (substitutes below) | 3 |
| Green in the serial sweep | **65 / 67** |
| Green after the two environment fixes | **67 / 67** |
| Typecheck | `outputs/SPEC021_TSC_FINAL_20261019.log` |

Raw per-file records: `outputs/SPEC021_GATE_RUN2.log` (one JSON line per file, numeric exit).

## The two non-green files, and why they are environment, not product

| File | Sweep exit | Cause | After the fix |
|---|---|---|---|
| `021-ci-guard-markers.test.ts` | 1 | 6/6 assertions passed; the `afterAll` worktree cleanup exceeded vitest's 10 s hook budget on this machine (~70 s for three trees) | exit 0, 6/6 |
| `021-version-branch.test.ts` | 1 | Same cleanup timeout | exit 0, 5/5 |

Both need `git` on `PATH`: the repo's git is PortableGit at
`D:/workbuddy/WorkBuddyAI/resources/vendor/PortableGit/cmd`. With it on `PATH` and the cleanup
budget raised to 120 s, both pass. **No assertion was changed** — only the teardown timeout.

## Named-but-absent files (documentation drift, not missing coverage)

| Named in tasks.md | Actual file | Covered behaviour |
|---|---|---|
| `021-public-stats-cache.test.ts` | `021-public-stats-handlers.test.ts` | snapshot bucket + 60 s key |
| `026-worship-root-loaders.test.tsx` | `021-ads-route-boundary.test.ts`, `ads-never-on-worship.test.ts` | root loader route gate |
| `026-worship-write-boundary.test.ts` | `026-worship-instrumentation.test.ts` (PGlite trigger), `026-worship-origin-events.test.tsx` | server + client boundary |

T013, T016 and T017 are ticked on the substitute suites. `tasks.md` still names the older
filenames; correcting them is a documentation edit outside this gate.

## One stale test corrected during the gate

`admin-data-contract-inventory-021` asserted that `admin-user-engagement.functions.ts` **still** had
its `.limit(2000)` cap ("Still open (T029 follow-up)"). T029 removed it, so the assertion was false.
It now records the repair and the file leaves the `capFiles` list — the same treatment the suite
already gave `admin-store-overview.ts`. Result 4/4, exit 0. Not weakened: an unclassified cap in any
remaining file still fails.

## Excluded from this gate

A broader 176-file sweep was also run (`outputs/SPEC021_GATE_RUN.log`, 170/176). Its six failures
were the two git suites, the stale inventory test, and three suites **no 021 task names**
(`membership-billing-guest-gate`, `membership-issue5-provider-lease`,
`membership-recurring-p1-repair`). Those three are baseline files outside this spec's scope and are
recorded as pre-existing, not as 021 regressions.

## Convergence status

An earlier draft of this section claimed `/speckit-converge` was not installed. That was wrong:
`~/.workbuddy-ai/skills/speckit-converge` exists. The command is run after this gate; convergence is
claimed only if it reports Converged, never on the strength of the gate alone.

## Skills actually loaded

No skill was loaded for this section. The serial ordering and the PASS/BLOCKED split were done
directly from the task contract and the observed exit codes. Earlier drafts of this file listed
`verification-loop` and `testing-reality-checker`; neither was invoked, so both rows are withdrawn.
