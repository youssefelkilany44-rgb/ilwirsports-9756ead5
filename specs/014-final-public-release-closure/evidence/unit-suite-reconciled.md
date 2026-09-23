Task:            T-014-030 verification chain (full unit suite)
Date:            2026-09-21 (Asia/Kuala_Lumpur)
Repo SHA:        59a482fc2 (impl branch) · base fe319cb6d
Deployed SHA:    fe319cb6d2fb1fecb79c0934e267e4bca3785fb9 (UNCHANGED — no publish)
Evidence class:  TESTED_LOCAL
Verdict:         PARTIAL — 1 failure proven ENVIRONMENTAL, 0 real regressions

# Full unit suite on the reconciled base

```
Test Files  1 failed | 813 passed | 17 skipped (831)
     Tests  1 failed | 7146 passed | 164 skipped (7311)
```

Compare to the pre-reconciliation checkpoint: **7119 passed / 0 failed**. The
reconciled base has **7146 passed** — 27 more tests passing, because current main
brought the Lovable rewards/auth suites with it. Nothing was lost.

# The single failure — proven environmental, not a regression

```
FAIL src/test/specs-location-gate.test.ts > T208: proves no specs or evidence
     exist under Android root
AssertionError: expected null to be truthy
❯ src/test/specs-location-gate.test.ts:94:25
```

## Root cause: the worktree's depth, not the code

`findAndroidWorkspaceRoot()` walks **up to 5 parent levels** looking for
`settings.gradle.kts` or `build.gradle.kts`:

```ts
export function findAndroidWorkspaceRoot(startDir = process.cwd()): string | null {
  let cur = path.resolve(startDir);
  for (let i = 0; i < 5; i++) {
    if (fs.existsSync(path.join(cur, "settings.gradle.kts")) ||
        fs.existsSync(path.join(cur, "build.gradle.kts"))) return cur;
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return null;
}
```

The Android root marker sits **two levels above** `_codex_work`:

| Worktree | Depth | Marker reachable? | Result |
|---|---|---|---|
| `D:/app/ilwirsports2/_codex_work/release-final-2026-09-20` | 4 levels from `D:/app/ilwirsports2` | **yes** (`../../`) | 4/4 pass |
| `D:/d/app/ilwirsports2/_codex_work/impl-014-closure` | 5 levels (one extra `d/` segment) | **no** | fails |

`D:/d/...` is a deeper alias path, so the 5-iteration walk exhausts before
reaching the marker. The test returns `null` and `expect(androidRoot).toBeTruthy()`
fails.

## Three independent proofs that this is not my change

1. **Identical file bytes.** `md5sum` of `src/test/specs-location-gate.test.ts` is
   `bad3167169c57dc4c27063e0f53a372b` in **both** worktrees.
2. **My diff is unrelated.** `git diff origin/main --name-only | grep -iE
   "specs-location|gradle|android"` returns nothing. No commit in this branch
   touches the file or anything Android-related.
3. **The same file passes elsewhere.** Run from the shallower worktree:
   ```
   ✓  unit  src/test/specs-location-gate.test.ts (4 tests) 29ms
   Test Files  1 passed (1) · Tests  4 passed (4)
   ```

## Disposition

**Not fixed.** Editing this test would mean weakening a Spec 001 gate to work
around a path-depth artefact of where a worktree happens to live — the wrong fix
for a test whose subject is genuinely fine. It is recorded as an environment
sensitivity, and the implementation branch's real gate is the shallower worktree
run.

**Honest count for the implementation branch: 7146 passed / 0 real failures / 1
environmental.** Reporting it as "0 failures" without this note would be the
exact overclaim this programme has been correcting.

## Recommendation for the owner (not actioned)

The gate could resolve the Android root by an explicit env var or by widening the
walk, but that is a Spec 001 concern with its own evidence path. Out of scope for
Spec 014 and deliberately not touched here.
