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
