# Local gates (T046)

Worktree `w-ms-1028`, branch `work/ms-1028`, baseline `a19798752`, 2026-10-30. Every command was
run from the worktree root. Nothing was pushed, deployed, migrated or written to a live database.

## Suites

```
NODE_OPTIONS="--experimental-loader=file:///.../.tmp/vitest-pinned-runner-loader.mjs" \
node ./node_modules/vitest/vitest.mjs run --workspace .tmp/vitest.unit.config.ts 027 023 026
```

**120 files, 1,341 tests, 0 failed.**

Spec 027 suites alone: **11 files, 142 tests, 0 failed**
(`027-session-create-recovery`, `027-lineup-bench`, `027-session-realtime`, `027-lineup-read-states`,
`027-marketplace-export`, `027-payment-integrity`, `027-notification-integrity`,
`027-mcp-confirmation-matrix`, `027-mcp-links`, `027-recap-story`, `027-session-polish`).

Two neighbouring suites (`023-ended-session-state`, `023-session-page-order`) could not load at
HEAD because their `@tanstack/react-start` mock omitted `createMiddleware`, which
`session-reviews.functions.ts` has imported since before this work. Adding `createMiddleware`,
`client` and `server` to those two mocks made both load and pass (19 tests). Test-only change.

## TypeScript

```
node --max-old-space-size=8192 ./node_modules/typescript/bin/tsc --noEmit
```

**Exit 0.** `npm run typecheck` uses the default heap and dies with
`FATAL ERROR: Ineffective mark-compacts near heap limit` on this machine; the 8 GiB form is the
same compiler with the same config. `pretypecheck` rewrites `public/version.json`; the file was
restored with `git checkout -- public/version.json` after each run.

## Lint

```
npm run lint
```

**Exit 1 — 55,396 errors, 532 warnings, repo-wide.** This is pre-existing debt across the
repository, not this work: the six new files lint clean on their own, and the modified files carry
`@typescript-eslint/no-explicit-any` errors that the files already had (`lineup.server.ts` takes an
untyped Supabase client in every function, including the three new strict readers, which follow
the same convention). New files checked individually with `eslint <file>`: 0 problems.

## Production build

```
npm run build
```

**Exit 0.** Client bundle `✓ built in 1m 51s`, Nitro generated `.output/nitro.json` and reported
`You can preview this build using npx vite preview`. The only messages are Vite warnings that
`"use client"` directives in dependency files were ignored; there is no build error. `prebuild`
rewrote `public/version.json`; it was restored afterwards.

The build output is **not** deployment proof. No `.output` artefact was uploaded.

## Known runner traps (repeated here so the next session does not rediscover them)

1. `npx vitest` resolves 2.1.9 from the repo root; the project pins 3.2.7. Use
   `node ./node_modules/vitest/vitest.mjs`.
2. The checked-in `vitest.workspace.ts` declares a Storybook browser project that needs Playwright;
   a plain `vitest run` stalls. Use `.tmp/vitest.unit.config.ts` (unit project only).
3. The shared `node_modules` symlink carries a stale top-level `@vitest/runner@2.1.9`; the pinned
   loader maps it to Vitest's nested 3.2.7 copy.
4. Several tests read `process.cwd()`; the process must run from the worktree root.
5. `npm run typecheck` and `npm run build` both run `bump-version.mjs`, which rewrites
   `public/version.json` — revert it or the diff carries a version bump that was never released.

## Pre-existing failures elsewhere — repaired 2026-10-30 (C-T06)

Five tests failed at HEAD for reasons unrelated to this work. All five are now repaired, with the
assertion intent preserved or strengthened:

| Test | Was | Repair |
|---|---|---|
| `all-mcp-tools-registered` → helper count | expected 11 helpers, actual 10 | `_store-publish-confirm.ts` was deliberately deleted in `9f1867e11` ("one confirm token") and folded into `_confirm-token.ts`; count set to 10 and `_confirm-token.ts` added to the anchor list |
| `mcp-premium-017` → fingerprint | expected a single-line `fingerprintConfirmState({ actor, action, payload })` | source is multi-line and also binds `lineup` and `whatsapp: digestUrl(whatsappUrl)`; assertion now whitespace-normalises and requires all five fields (stronger than before) |
| `mcp-premium-017` → host guard count | expected exactly 3 `requireSessionHost(ctx,` | file has 5 exported ops and 5 guards; now asserts guards == exported ops and pins the op count at 5 |
| `mcp-feed-read-errors` ×2 | `_admin` mock omitted `supabaseForUser`, which `_staff.ts` imports for `requireStaff` | mock now provides `supabaseForUser` with a `has_role → true` fake, so the **real** `requireStaff` path runs |

Verification: the three files pass **26/26**. The full `mcp` filename batch passes **98 of 99 files /
883 of 884 tests**; the single failure is `022-sm-session-mcp-matrix.test.ts`, which passes **16/16**
when run alone (known flake, also seen before this change — recorded as a flake, not a pass).

## Pre-existing failures elsewhere (historical, now repaired)

In a wider `mcp lineup` run, five tests failed at HEAD for reasons unrelated to this work (proved by
`git diff` being empty for every referenced file, and by the baseline content):

- `all-mcp-tools-registered.test.ts` expected 11 `_*.ts` helpers; HEAD has 10.
- `mcp-premium-017.test.ts` expected a `host-create-session.ts` fingerprint string that HEAD did
  not contain, and 3 `requireSessionHost(ctx,` calls where HEAD has 5.
- `mcp-feed-read-errors.test.ts` mocked `_admin` without `supabaseForUser`, which the untouched
  `admin-get-channel-feed-status.ts` imports.
