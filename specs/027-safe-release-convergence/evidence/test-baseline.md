# Focused Test Baseline

**Date**: 2026-10-30  
**Worktree**: `w-ms-1028`  
**HEAD**: `a197987527fe8a770326b4190ed849e67c3a81ae`  
**Runner**: Vitest 3.2.7, unit-only workspace, pinned-runner loader  
**Result**: **12 files passed, 213/213 tests passed, 0 failed**  
**Class**: locally tested source only. No live or deployed claim.

## Exact command

Run from the worktree root. The tests use `process.cwd()` for source reads, so
invoking them from the parent worktree produces false path failures.

```bash
cd "D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-ms-1028" && \
NODE_OPTIONS="--experimental-loader=file:///D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-ms-1028/.tmp/vitest-pinned-runner-loader.mjs" \
node ./node_modules/vitest/vitest.mjs run \
  --workspace .tmp/vitest.unit.config.ts \
  src/test/023-lineup-server.test.ts \
  src/test/023-mcp-lineup.test.ts \
  src/test/023-wizard-lineup.test.tsx \
  src/test/023-session-lineup.pglite.test.ts \
  src/test/store-parcel.test.ts \
  src/test/store-parcel-export.test.ts \
  src/test/022-rv-recap.test.tsx \
  src/test/022-rv-auto-recap.test.ts \
  src/test/022-c2-hitpay-runtime.test.ts \
  src/test/hitpay-webhook-contract.test.ts \
  src/test/hitpay-idempotency.test.ts \
  src/test/026-hitpay-panel-ui.test.tsx
```

Machine-readable run:

```bash
# same command plus:
--reporter=json --outputFile=.tmp/baseline-cwd.json
```

The JSON result reported `numTotalTests: 213`, `numPassedTests: 213`,
`numFailedTests: 0`.

## Pre-existing failures

None in the focused suites when the process working directory is the isolated
worktree. The suites emit expected stderr about missing `SUPABASE_URL` /
`SUPABASE_SERVICE_ROLE_KEY` while exercising soft-failure paths; those messages
did not fail a test and are not live evidence.

## Negative controls

1. **Wrong working directory**: running the same command with `--root` set to the
   worktree but the process still in the parent produced **8 failed files / 34
   failed tests**, including `ENOENT` reads of parent-relative paths. This was an
   invocation defect, not an application regression.
2. **Runner without the pinned loader**: Vitest aborts before collection with
   `Vitest failed to find the runner` because the shared `node_modules` has a
   stale top-level `@vitest/runner@2.1.9`. The loader redirects to Vitest’s nested
   pinned `3.2.7` copy.
3. **Smoke test**: `src/test/store-parcel.test.ts` alone passed **16/16**, proving
   collection, setup, and assertions execute rather than silently collecting zero
   tests.

## Scope limit

These are local tests. They do not prove realtime delivery, RLS, a populated
browser journey, sandbox payment behaviour, notification delivery, seller-centre
acceptance, or the deployed build.
