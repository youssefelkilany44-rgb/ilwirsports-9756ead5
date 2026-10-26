# GUARDRAILS — why the app breaks and the permanent rules that stop it

Owner question (2026-10-26): "As we add features, why do things break? How do we secure the app for the future?"
This file is for every agent. Each failure below has a symptom, a root cause, and the permanent rule or test that now
prevents it. Status is checked against the shared worktree (branch `cloud/023`) on 2026-10-26, not against a deploy.

## Decision record: 2026-10-26 — stay on the current stack; do not rewrite in Rust or Go

Decision: keep TanStack Start, React, Supabase, Cloudflare, Capacitor and Lovable. Add guardrails. Do not rewrite.

Why not Rust or Go: none of today's failures were language-level. `tsc` was green every time. The failures were:
1. a bundle boundary (a Node built-in reachable from browser code), which only a real production build sees;
2. a test that encoded the bug (the label/data wiring);
3. a missing journey test (the empty-state primary action);
4. Lovable bot merges that strip guarded code.
A rewrite would not fix any of these. It would also abandon the Lovable publish path, the TanStack server-function
model, and Supabase RLS, which is where the security actually lives. The cost is a rewrite and a live-publish risk.
The fix is cheaper: a build gate, static guards, journey tests, and a bot-merge checklist.

## The five failure classes

### 1. Bundle boundary: Node built-in reached from the browser bundle (publish blocked)
- **Symptom:** `vite build` fails: `createHash is not exported by "__vite-browser-external"`. Lovable reports
  "Build errors need fixing" and publishing is blocked.
- **Root cause:** `src/lib/session-article/automation.server.ts` imported `node:crypto`. It was reached from client code
  through a dynamic `import()` inside `createSessionCore` (`src/lib/sessions.functions.ts`, a plain exported function,
  not inside a `.handler(` body). tsc, unit tests, review-diff and the pre-push guard all passed.
- **Permanent protection:**
  - `src/test/guardrail-no-node-builtins-in-client-reachable.test.ts` (AST scan of `src/lib/**`): fails on any NEW
    Node built-in import in a non-`*.server` file, and on any NEW dynamic `*.server` import from a plain function in a
    `*.functions.ts` file. Verified server-only files are listed explicitly; existing offenders are WARN.
  - `src/test/023-session-article-bundle-safe.test.ts` (already at HEAD) keeps `src/lib/session-article/` free of built-ins.
  - `scripts/build-gate.cjs --run`: the real production build plus a log scan for the two browser-externalization lines.
    **Cloud sessions only.** The PC follows the "no local builds" rule unless the owner asks for that specific build.
- **Status:** the `node:crypto` import is gone from `automation.server.ts` (pure-JS SHA-256 helper). The dynamic
  `*.server` import is still at `sessions.functions.ts:384` and is on the WARN list. The real build has NOT been run
  by this worker (owner rule: the coordinator runs builds). UNVERIFIED until a cloud `build-gate --run` passes.

### 2. The Lovable bot strips the preview-auth A-B-A guard
- **Symptom:** `src/integrations/supabase/previewAuthStorage.ts` loses the A-B-A revision guard: the
  `const revisions = new Map<string, number>()` bookkeeping and the `revision(key) !== startedAt` check in its storage
  writes. The owner counts 8 removals. The file has 31 commits in git history.
- **Root cause:** Lovable's bot (`gpt-engineer-app[bot]`) commits straight to `main` on Publish, Fix error, Try to fix
  and the security scanner, and its generated version of the file has no guard. The git history has 322 bot-authored
  commits on `main`.
- **Permanent protection:** `src/test/phase-c-hotfix-1004.test.tsx` fails when the guard is gone. `scripts/pre-push-main-guard.cjs`
  lists the guard as a protected marker. Last good state: commit `3e8e86c4e`.
- **Status:** guard present in the worktree; the phase-c test passes in this run.
- **Procedure after every bot merge:** see "After a Lovable bot merge" below.

### 3. A label wired to the wrong number ("hosted worldwide" tile showed 0)
- **Symptom:** the Home tile whose copy says "hosted worldwide" (`home.proof.sessionsGuide`) showed 0.
- **Root cause (verified at HEAD):** `src/routes/_tabs.index.tsx:782` passed `stats?.openSessions` (the upcoming
  open-session snapshot, zero once sessions had ended) into `<GlobalProofTiles sessions=...>`. The correct field is
  `hostedSessions` (app-wide, public, non-cancelled, non-QA), produced in `src/lib/home.functions.ts`.
- **Discrepancy noted:** the owner said the tests pinned the wrong prop. At HEAD, `src/test/021-home-tile-public-count.test.tsx`
  asserts `sessions={stats?.hostedSessions}`, which the HEAD route does not match. So that test would have been red at
  HEAD. Which version of that test ran in CI is UNVERIFIED.
- **Permanent protection:** `src/test/guardrail-label-data-wiring.test.ts` pins each guide label to its own prop
  (`sessionsGuide`→`sessions`, `clubsGuide`→`clubs`, `mvpsGuide`→`mvps`), requires the route to pass
  `hostedSessions`, and requires `home.functions` to produce it. Negative controls use the HEAD wiring.
- **Status:** green in the worktree (the HOME-TILES fix is staged in the index).

### 4. The primary action disappears on an empty list (create-session button)
- **Symptom:** the Sessions tab shows no create button when there are no sessions. Nobody can host from an empty tab.
- **Root cause (verified at HEAD):** `src/routes/_tabs.sessions.tsx:1065` rendered
  `<SessionsCreateFab hidden={filterSheetOpen || displayList.length === 0} />`. An empty list hid the only path to hosting.
  No test asserted that the primary action is always reachable.
- **Permanent protection:** `src/test/guardrail-primary-actions-reachable.test.tsx` requires the FAB's `hidden` expression
  to be free of `displayList` and `.length` checks. The filter sheet may still hide it.
- **Status:** the fix is in the worktree (uncommitted): `hidden={filterSheetOpen}`. The guard is green there and red at HEAD.

### 5. Hot-spot files collide when several lanes edit them at once
- **Symptom:** merge conflicts, lost edits, and one lane's test fails because another lane changed an unrelated section.
- **Measured 2026-10-26 in the shared worktree (line counts):**
  - `src/lib/i18n-domain-resources.ts` 3,982 lines (edited by 6 lanes at once)
  - `src/lib/admin.functions.ts` 4,712 lines
  - `src/lib/sessions.functions.ts` 3,130 lines
  - `src/routes/sessions.$sessionId.tsx` 2,075 lines
  - `src/routes/_tabs.sessions.tsx` 1,652 lines
  - `src/routes/admin.leagues.$leagueId.tsx` 1,324 lines (owner reports 297 lint errors; NOT re-measured by this worker)
- **Rules:**
  - One writer per hot file at a time. The coordinator assigns the lane; other lanes work in a separate worktree.
  - Split i18n by domain (one resource file per domain, merged at a single index). Stop adding keys to the 3,982-line file.
  - Extract route sections into components. A route file is a shell, not a feature.
  - New functions with a `.handler(` body go in their own `*.functions.ts`. Helpers that need server code go in `*.server.ts`.

## Rules every agent follows

1. **Green tsc and green unit tests do NOT prove the app builds or the screen works.** Before any push to `main` that
   touches a shared boundary (`src/lib/**`, `*.functions.ts`, `*.server.ts`, `src/integrations/**`, routes, `package.json`,
   `bun.lock`), run `node scripts/build-gate.cjs --run` in a cloud session, then open the screen (`scripts/live-smoke.mjs`
   after publish).
2. **Never wire a label to a number without a test that names the field.** The test asserts the prop, not the copy.
3. **Primary actions are reachable in empty, loading and error states.** A visibility condition may hide an action only
   when another path to the same action exists.
4. **Never import a Node built-in into code a browser can reach.** Use `*.server.ts`. A `.functions.ts` file may use
   built-ins only inside a `.handler(` body.
5. **Do not add dynamic `import()` of a `*.server` module from a plain function in a `*.functions.ts` file.** Move it
   into a handler, or into a `*.server.ts` helper that the handler calls.
6. **Journey tests, not only unit tests.** An in-app navigation journey (store → product → CTA, empty Sessions tab)
   catches what a fresh page load does not.
7. **A guard test must fail on the bug.** Each guard has a negative control in its own file (a fixture with the bug).

## After a Lovable bot merge (every time)

1. `git fetch origin main` and `git log --oneline HEAD..origin/main` to see what the bot committed.
2. Merge with `--ff-only` (or rebase your work on top). Never force-push `main`. Keep the bot's migration files.
3. Diff `src/integrations/supabase/previewAuthStorage.ts` against the last good commit `3e8e86c4e` and restore the guard.
   `src/test/phase-c-hotfix-1004.test.tsx` fails if it is gone.
4. Mirror any new `drizzle/migrations/*.sql` into `supabase/migrations/<ts>_mirror_drizzle_<name>.sql` (DRIZZLE MIRROR LAW).
5. Run `node scripts/pre-push-main-guard.cjs` and require `PRE-PUSH GUARD: OK` before the push.

## Safety nets that are currently dead

The CI gates that should catch class 1 are not running usefully. Evidence (GitHub Actions API, read by this worker on 2026-10-26):

| Run | Workflow | Head | Conclusion | Duration (run / job) |
|---|---|---|---|---|
| 40356100746 | Push gate (review + lockfile + build) | `main` 3e8e86c4e | failure | run 16:07:49 → 16:07:53 (~4 s) |
| 40356101425 | Session Core Contract | `main` 3e8e86c4e | failure | run ~11 s; job 16:07:50 → 16:07:53 (~3 s), `ubuntu-latest` |
| 40356100957 | PlayerChip sweep | `main` 3e8e86c4e | failure | ~3 s |
| 40356100943 | E2E Data Access Verify | `main` 3e8e86c4e | failure | ~5 s |
| 40357949297 | Build smoke + bundle budget + deep-link E2E | `cloud/023` eeca123fed | failure | ~3 s (not `main`) |

- All `main` runs fail in 3–11 seconds, which is too fast for any real job. They are consistent with a runner that never
  starts (the owner reported `runner_id 0` and no logs). The API used here does not expose runner assignment, so the
  runner_id claim is UNVERIFIED by this worker.
- **Owner action (UNVERIFIED cause):** check GitHub → Settings → Billing and plans (spending limit) and the Actions tab
  for the repository. Until a `main` run goes green, the class-1 safety net is dead, and the local build gate is the
  only real build check.

## What is verified vs. not (2026-10-26)

| Claim | Evidence | Status |
|---|---|---|
| `build-gate.cjs` scanner matches the real sample lines | `guardrail-build-gate-scanner.test.ts` 14/14 green; regex broken → 3 red; restored | verified (tests) |
| Node-builtin guard catches a new offender | 9 green with 68 WARN; drop the automation entry → red naming it; stale entry → red; drop hitpay entry → red | verified (tests) |
| Create-button guard red at HEAD | `git show HEAD:src/routes/_tabs.sessions.tsx`: `displayList.length === 0` gate | verified (static) |
| Create-button fix present in worktree | `_tabs.sessions.tsx:1075`: `hidden={filterSheetOpen}` (uncommitted) | verified (static) |
| Home tile label guard red at HEAD | `git show HEAD:src/routes/_tabs.index.tsx`: `sessions={stats?.openSessions}` | verified (static) |
| Production build passes | not run (owner rule: coordinator runs builds) | UNVERIFIED |
| Dynamic `*.server` imports are safe in the client bundle | 67 sites on WARN list; build not run | UNVERIFIED |
| Lovable publish succeeds | not checked here | UNVERIFIED |

## Current WARN list (existing offenders, printed by the guard)

The Node-built-in guard prints these on every run. Fixing one means deleting its line from `EXISTING_OFFENDERS`
(the test fails if an entry no longer matches, so the list only shrinks). Summary as of 2026-10-26:
- 1 Node built-in: `src/lib/hitpay-replay.functions.ts` (`require("crypto")` in a helper that only the handler calls;
  the file is client-reachable through `src/components/staff/StaffOrderChip.tsx`).
- 67 dynamic `*.server` imports outside a handler in 39 `*.functions.ts` files. The largest: `admin.functions.ts` (6),
  `sessions.functions.ts` (5, including the `createSessionCore` → `automation.server` site at line 384).
- 19 Node-built-in imports in `src/lib/mcp/**` are VERIFIED server-only (no client route or component imports `@/lib/mcp/`).
