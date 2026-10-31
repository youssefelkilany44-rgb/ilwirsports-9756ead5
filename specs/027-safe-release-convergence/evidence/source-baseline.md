# Source Baseline

**Date**: 2026-10-30  
**Worktree**: `w-ms-1028`  
**Branch**: `work/ms-1028`  
**HEAD**: `a197987527fe8a770326b4190ed849e67c3a81ae`

## Scope at baseline

Recorded again on 2026-10-30 before T003:

```text
M .gitignore
M .specify/feature.json
?? specs/027-safe-release-convergence/
```

- `.gitignore` adds `.tmp/` for the local unit-only runner configuration.
- `.specify/feature.json` points to `specs/027-safe-release-convergence`.
- The spec 027 directory is new planning/evidence material.
- No application source, migration, payment configuration, deployment, or live database mutation has been performed for spec 027.
- The parent worktree is not evidence for this feature and remains untouched.

## Unit runner evidence

`node_modules` in this worktree is a symlink to the shared
`pc-coordinate-1027/node_modules` tree. That tree carries a stale top-level
`@vitest/runner@2.1.9` beside Vitest's pinned `3.2.7` nested copy. Vitest 3
loaded the stale copy in `src/test/setup.ts` and aborted before collecting any
test with `Vitest failed to find the runner`.

`.tmp/vitest-pinned-runner-loader.mjs` redirects only
`@vitest/runner` and `@vitest/runner/utils` to the pinned nested copy. No
dependency or application file was changed.

Verified command:

```bash
NODE_OPTIONS="--experimental-loader=file:///D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-ms-1028/.tmp/vitest-pinned-runner-loader.mjs" \
node "D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-ms-1028/node_modules/vitest/vitest.mjs" \
  run \
  --root "D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-ms-1028" \
  --workspace "D:/app/ilwirsports2/_codex_work/workspace-move-recovery/w-ms-1028/.tmp/vitest.unit.config.ts" \
  src/test/store-parcel.test.ts
```

Result: Vitest `3.2.7`, one unit project, **1 file / 16 tests passed**, no
Storybook project. This is local runner evidence only.

## Evidence classes

Claims remain separate throughout implementation:

1. **Source-ready**: the current file contains the relevant implementation or guard.
2. **Locally tested**: a named local test or rendered local journey passed at a recorded SHA.
3. **Live-database-proven**: an authorized live path established schema, RLS, realtime, or data behaviour.
4. **Deployed-browser-proven**: the exact deployed build was exercised in a browser.
5. **Sandbox-payment-proven**: an authorized sandbox payment path produced the stated result.
6. **Provider/device-notification-proven**: the stated provider/device actually exhibited the notification result.

A push, Lovable-reported commit, HTTP 200, green build, or data presence is not deployment proof. Phase D starts only when production `/version.json` equals the pushed SHA.
