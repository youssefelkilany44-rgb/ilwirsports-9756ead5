# Deploy proof — 2026-10-29

A push is not a deploy. This records what the network said, not what the process intended.

## What was pushed

`28d7e76d9` — 58 commits ahead of `origin/main`, 0 behind, fast-forward only.

The push was **rejected the first time**, by this repo's own guard, not by GitHub:

```
FATAL ERROR: Ineffective mark-compacts near heap limit … JavaScript heap out of memory
ok   guard tests
PRE-PUSH GUARD: 1 problem(s). DO NOT PUSH main.
```

`scripts/install-git-hooks.cjs` installs `.git/hooks/pre-push`, which `exec`s
`scripts/pre-push-main-guard.cjs` in the pushing shell's environment. The guard runs
`tsc --noEmit`, which needs more than the default heap on this tree. The guard was
**not** bypassed — `ILWIR_SKIP_PUSH_GUARD` was left unset and `--no-verify` was never
used. The fix was to give the hook the heap it needs:

```bash
NODE_OPTIONS=--max-old-space-size=8192 git push origin HEAD:main
```

The guard then passed in full (fast-forward check, preview-auth guard, SSR sanitiser,
109 migrations scanned for TRUNCATE-in-function, committed-closure, diff review,
lockfile, tsc, guard tests).

## What production says

`scripts/verify-deploy.mjs` — the negative control runs **first**, so a later 200 cannot
be explained by a catch-all handler.

| probe | result | meaning |
|---|---|---|
| `/__negative_control_mvsn5lwe` | **404** | the origin is not answering everything with 200 |
| `/teams` | **200**, 20,857 bytes, 384 ms | a route that exists only on the pushed branch is being served |
| `/` | **200**, 255 ms | the app is up |

**DEPLOYED.** Lovable rebuilt in roughly 9 minutes; `/teams` answered 404 on 25
consecutive polls before turning 200.

## What production could not say

`/version.json` serves:

```json
{
  "build": "unknown",
  "timestamp": 1793049231,
  "branch": "edit/edt-898ab1e7-14bb-4109-b7c5-767eaa5af14d",
  "repo_owner": null,
  "repo_name": null
}
```

`1793049231` is **2026-10-26T21:13:51Z**, the commit time of `29c8f3b0` — which is what
the *committed* `public/version.json` still says. So the build regenerates the file,
keeps the old timestamp and branch from the committed copy, and loses the SHA.

### The same experiment, one build later — this is the proof

After Lovable rebuilt again, the committed and the served file can be compared directly:

| | committed `public/version.json` | served `/version.json` |
|---|---|---|
| `build` | `28d7e76d93c3e9cf56416f622b7379a1565ac8ce` | `unknown` |
| `timestamp` | `1793221625` | `1793221625` |
| `branch` | `edit/edt-01bb9826-…` | `edit/edt-01bb9826-…` |

Identical timestamp, identical branch, **only `build` differs**. The commit is right there
in the file the build reads, and the build still serves `unknown`. That rules out "the
build had no git metadata to find" as the whole story: whatever writes the served copy
is replacing a value it already had.

**Root cause.** `scripts/bump-version.mjs` gives `timestamp` and `branch` a fallback to
the previously committed file (lines 49-57, 90-99) and gives `sha` none (line 80-88).
So when git metadata is unavailable, the two fields survive from the old file and the
third is overwritten with `"unknown"`.

That is not a harmless placeholder, because `"unknown"` is a truthy string. Seven e2e
specs read it as `?? "UNKNOWN"` and stamped their evidence with it.
`e2e/admin-store-routes-sweep.spec.ts` threw an error reading *"refusing to stamp rows
with UNKNOWN"* while returning exactly that.

**Fixed here:** `e2e/_helpers/build-sha.ts` validates the shape and throws
`UnverifiableBuildError`; `bump-version.mjs` now emits `build_source: env|git|unknown`
so the state is labelled instead of silent; the store sweep uses the helper. Pinned by
`src/test/022-build-sha-guard.test.ts` (12 tests), whose negative control feeds the
exact production value `"unknown"`.

**Still open:** the other six consumers (`a3-visual-a11y-pass`, `admin-w0-runtime-inventory`,
`cuj-1/2/6/8`) still accept the placeholder, and the build needs git metadata or an
injected SHA before any lane can honestly satisfy *"name that SHA"*.

Until then: **UNVERIFIED —** which commit production was running when anything was
measured against it.

## Bottom navigation, measured on the deployed origin

No credentials needed — the shell renders its tab row for visitors.

`scripts/measure-bottom-nav.mjs`, DOM rects at three widths:

| width | items | smallest target | gaps |
|---|---|---|---|
| 320 px | 7 | 44 × 59.5 | 1, 1, 1, 1, 1, 1 |
| 375 px | 7 | 49.84 × 59.5 | 3 each |
| 414 px | 7 | 55.42 × 59.5 | 3 each |

Every target clears 44 × 44 and every gap is strictly positive. At 320 px the gaps are
**1 px** — positive, but thin.

This contradicts `src/test/bottom-nav-seven-tabs.test.ts:70`, which asserts 320 px
"genuinely cannot host seven 44 px targets" (7×44 + 6×3 + 8 = 334 > 320). The row fits
because `flex-1` + `justify-between` shrink the gaps to 1 px rather than overflowing. The
arithmetic model in that test is wrong at 320 px; the test still passes because it
asserts its own arithmetic, not the rendered result.

## Reproduce

```bash
EXPECTED_SHA=28d7e76d9 node scripts/verify-deploy.mjs --wait 900
node scripts/measure-bottom-nav.mjs
```
