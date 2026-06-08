# Visual Baselines & Tolerance Lock

This doc covers the two coupled artifacts that gate the authBoot E2E visual
regression checks:

| File                                | Purpose                                                 |
| ----------------------------------- | ------------------------------------------------------- |
| `e2e/**/*-snapshots/*.png`          | Committed screenshot baselines per browser engine.      |
| `.github/visual-tolerance.lock`     | The pixel-diff tolerance CI is allowed to use.          |

The `auth-boot-e2e` workflow fails the job if the `E2E_VISUAL_TOLERANCE` env
(populated from the `visual_tolerance` workflow input, default `0.02`) differs
from the value in `visual-tolerance.lock` **unless** the same PR also updates
baseline snapshots. That guard exists so tolerance can never silently loosen.

## Quick recipes (copy-paste)

### Loosen the tolerance from 0.02 → 0.03 on `main`

```bash
# 1. Regenerate baselines for every engine that ships.
node scripts/update-visual-baselines.mjs --confirm --project=chromium
node scripts/update-visual-baselines.mjs --confirm --project=firefox
node scripts/update-visual-baselines.mjs --confirm --project=webkit

# 2. Update the lock so CI's drift guard accepts the new value.
E2E_VISUAL_TOLERANCE=0.03 node scripts/update-visual-tolerance-lock.mjs           # dry-run
E2E_VISUAL_TOLERANCE=0.03 node scripts/update-visual-tolerance-lock.mjs --confirm # apply

# 3. Commit baselines + lock in the SAME PR (both required by CI).
git add e2e/**/*-snapshots/*.png .github/visual-tolerance.lock
```

### Refresh baselines on a feature branch (intentional UI change)

```bash
# Override the branch guard — only after the team agrees the change is intended.
UPDATE_BASELINES_ALLOW=1 node scripts/update-visual-baselines.mjs --confirm --project=chromium
UPDATE_BASELINES_ALLOW=1 node scripts/update-visual-baselines.mjs --confirm --project=firefox
UPDATE_BASELINES_ALLOW=1 node scripts/update-visual-baselines.mjs --confirm --project=webkit
```

### Bless an existing visual drift without touching the tolerance

```bash
# Preflight failed ONLY on the visual assertion → re-run with both flags.
ALLOW_VISUAL_DRIFT=1 node scripts/update-visual-baselines.mjs --confirm
```

### Dry-run before any change (always safe)

```bash
node scripts/update-visual-baselines.mjs                    # preflight, no writes
E2E_VISUAL_TOLERANCE=0.03 \
  node scripts/update-visual-tolerance-lock.mjs             # prints current → next
```

### Exit-code reference for `update-visual-tolerance-lock.mjs`

| Exit | Meaning                                                              |
| ---- | -------------------------------------------------------------------- |
| `0`  | Success, or no change needed (lock already matches).                 |
| `10` | `E2E_VISUAL_TOLERANCE` is unset or empty.                            |
| `11` | Value is not a valid pixel-diff ratio in `(0, 1]`.                   |
| `12` | A change would be applied but `--confirm` is missing.                |
| `13` | Filesystem write failed.                                             |



## When to update the tolerance lock

Update the lock only when you have a deliberate reason to change the
allowed diff (a rendering engine bump, a new font, an antialiasing change).
Bug fixes that reduce diff must not loosen the lock.

```bash
# 1. Dry-run — prints current vs. next, writes nothing.
E2E_VISUAL_TOLERANCE=0.03 node scripts/update-visual-tolerance-lock.mjs

# 2. Apply once you've reviewed the diff.
E2E_VISUAL_TOLERANCE=0.03 node scripts/update-visual-tolerance-lock.mjs --confirm
```

The script refuses to write without `--confirm` and validates the value is a
plain numeric ratio. Commit `.github/visual-tolerance.lock` **in the same PR**
as any updated baselines so the CI drift guard sees both changes together.

## How to regenerate baselines safely

`scripts/update-visual-baselines.mjs` is the only sanctioned path. It:

1. Runs the spec against the **current** baselines first (preflight).
2. Refuses to overwrite unless `--confirm` is passed AND the preflight either
   passed cleanly or failed *only* on the visual assertion.
3. Refuses to run on a PR or non-`main` branch unless `UPDATE_BASELINES_ALLOW=1`
   is set. The error message prints the branch, CI context, and snapshot dirs
   that would have been touched.

```bash
# Local main checkout, default project (chromium):
node scripts/update-visual-baselines.mjs               # preflight only
node scripts/update-visual-baselines.mjs --confirm     # write baselines

# Per-engine:
node scripts/update-visual-baselines.mjs --confirm --project=firefox
node scripts/update-visual-baselines.mjs --confirm --project=webkit

# Override the branch guard (only after the team agrees):
UPDATE_BASELINES_ALLOW=1 node scripts/update-visual-baselines.mjs --confirm

# Bless an existing visual drift even when the preflight failed:
ALLOW_VISUAL_DRIFT=1 node scripts/update-visual-baselines.mjs --confirm
```

### Checklist before committing

- [ ] Baselines regenerated for **every** engine that runs in CI
      (`chromium`, `firefox`, `webkit`).
- [ ] If `E2E_VISUAL_TOLERANCE` changed, `.github/visual-tolerance.lock` is
      updated in the same commit.
- [ ] Reviewer eyeballed the new `.png` files — no unintended UI drift.
- [ ] Spec name in the snapshot filenames matches the engine suffix
      (`auth-boot-slow-network-…-chromium.png`, etc.).

## CI evidence inputs (retention & pruning)

The `auth-boot-e2e` workflow exposes `workflow_dispatch` inputs so you can
tune retention per debugging session without editing the workflow:

| Input              | Default | Effect                                             |
| ------------------ | ------- | -------------------------------------------------- |
| `retention_days`   | `7`     | `actions/upload-artifact` retention.               |
| `prune_video_size` | `5M`    | `find … -size +N -delete` for `*.webm`.            |
| `prune_age_days`   | `7`     | `find … -mtime +N -delete`.                        |
| `visual_tolerance` | `0.02`  | `E2E_VISUAL_TOLERANCE` for the run.                |

`scripts/test-prune-thresholds.mjs` exercises the exact `find` invocations
against a fabricated `test-results/` tree and runs in the
`auth-boot-e2e-prune-smoke` workflow on every PR that touches the pruning
config or this script.

## Required environment variables for the recipes

The copy-paste commands above rely on these env vars. Export them in your
shell (or pass inline) before running the scripts:

| Variable                  | Used by                                              | Notes                                                                 |
| ------------------------- | ---------------------------------------------------- | --------------------------------------------------------------------- |
| `E2E_VISUAL_TOLERANCE`    | `update-visual-tolerance-lock.mjs`, Playwright spec  | Required to write the lock. Number in `(0, 1]`, e.g. `0.03`.          |
| `UPDATE_BASELINES_ALLOW`  | `update-visual-baselines.mjs`                        | Set to `1` to override the branch guard on PRs / non-`main` branches. |
| `ALLOW_VISUAL_DRIFT`      | `update-visual-baselines.mjs`                        | Set to `1` to bless a preflight that failed *only* on the visual diff. |
| `PLAYWRIGHT_BASE_URL`     | Playwright spec invoked by both scripts              | Defaults to `http://localhost:8080`. Override if the dev server moved. |
| `GITHUB_TOKEN`            | `gh workflow run`, artifact downloads                | Only required when triggering / fetching from `auth-boot-e2e` via CLI. Use `gh auth login` instead when possible. |
| `GITHUB_BASE_REF`         | Drift guard (set automatically in CI)                | Only set this manually if reproducing the CI guard locally.           |
| `PRUNE_VIDEO_SIZE`        | `test-prune-thresholds.mjs`, workflow input          | Matches `find … -size +N`. Default `5M`.                              |
| `PRUNE_AGE_DAYS`          | `test-prune-thresholds.mjs`, workflow input          | Matches `find … -mtime +N`. Default `7`.                              |
| `RETENTION_DAYS`          | `test-prune-thresholds.mjs`, workflow input          | Positive integer ≤ 90. Default `7`.                                   |

Example: trigger the workflow with custom retention from the CLI.

```bash
export GITHUB_TOKEN=ghp_xxx   # or use `gh auth login`
gh workflow run auth-boot-e2e.yml \
  -f visual_tolerance=0.03 \
  -f retention_days=14 \
  -f prune_video_size=10M \
  -f prune_age_days=14
```

## Validating snapshot filenames

`scripts/validate-snapshot-names.mjs` enforces the per-engine slow-network
naming convention (`<slug>-<chromium|firefox|webkit>(-os)?.png`) and fails if
any engine is missing a baseline. Run it before committing new snapshots:

```bash
node scripts/validate-snapshot-names.mjs
```

## `update-visual-baselines.mjs` flags

| Flag           | Behaviour                                                              |
| -------------- | ---------------------------------------------------------------------- |
| _(none)_       | Preflight only — runs the spec, no writes.                             |
| `--dry-run`    | Lists every baseline PNG that *would* be regenerated for the project. Mutually exclusive with `--confirm`. |
| `--confirm`    | Actually rewrites the baseline snapshots.                              |
| `--project=X`  | One of `chromium` / `firefox` / `webkit`. Defaults to `chromium`.      |
