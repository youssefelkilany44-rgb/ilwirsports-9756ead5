# ChatGPT Codex is Connected!
# Testing Background Agent Loop!
# ILWIR Sports

## Restoring the Last Good History Snapshot

Use this guide when the database is in a broken state (e.g. tables with RLS enabled but zero policies, missing grants, or widespread permission errors between user and admin roles).

### Snapshot Boundary

The **last good History snapshot** is the project state immediately **before** `2026-05-30 19:09 UTC` — i.e. before migration:

```
20260530190918_6f81a500-861b-4129-9af2-7a4ede2fa33f.sql
```

Everything from that timestamp onward is part of the regression that wiped per-table RLS policies and altered view/function ownership.

### Step 1 — Restore via Lovable History

1. Open the project in Lovable.
2. Click **History** (top bar).
3. Scroll to the entry **just before** `2026-05-30 19:09 UTC` (the last entry on `2026-05-30 14:26` is the recommended target — migration `20260530142642_b3b8263e...sql`).
4. Click **Restore** on that snapshot.
5. Wait for the restore to complete. The schema, RLS policies, grants, and view/function ownership will be reverted to the known-good state.

> ⚠️ Restoring rolls back **both code and database**. Anything merged after the snapshot will need to be re-applied manually.

### Step 2 — Migrations to KEEP (already in the snapshot)

These are part of the restored baseline. Do **not** re-run them:

| Date (UTC) | File |
|---|---|
| 2026-05-30 10:03 | `20260530100351_543d407e...sql` |
| 2026-05-30 10:07 | `20260530100754_9adbca57...sql` |
| 2026-05-30 10:15 | `20260530101525_44e61633...sql` |
| 2026-05-30 10:32 | `20260530103251_254d57c1...sql` |
| 2026-05-30 10:53 | `20260530105341_8934118f...sql` |
| 2026-05-30 11:44 | `20260530114454_51711ee6...sql` |
| 2026-05-30 11:54 | `20260530115407_f8f40f70...sql` |
| 2026-05-30 12:03 | `20260530120302_27691d60...sql` |
| 2026-05-30 14:26 | `20260530142642_b3b8263e...sql` |

### Step 3 — Migrations to RE-APPLY (intentional, post-snapshot)

After the restore completes, re-apply only the migrations below, **in order**. Review each one first — skip any that re-introduce the RLS regression.

| Order | Date (UTC) | File | Purpose | Action |
|---|---|---|---|---|
| 1 | 2026-05-30 19:09 | `20260530190918_6f81a500...sql` | ⚠️ Review carefully — likely source of regression | **Inspect before applying** |
| 2 | 2026-05-30 19:12 | `20260530191229_9e37e2e2...sql` | ⚠️ Review | **Inspect** |
| 3 | 2026-05-30 19:17 | `20260530191759_6e201474...sql` | ⚠️ Review | **Inspect** |
| 4 | 2026-05-30 19:19 | `20260530191959_55d80a71...sql` | ⚠️ Review | **Inspect** |
| 5 | 2026-05-30 19:20 | `20260530192042_8655fe30...sql` | ⚠️ Review | **Inspect** |
| 6 | 2026-05-30 19:21 | `20260530192151_e9db2c19...sql` | ⚠️ Review | **Inspect** |
| 7 | 2026-05-30 19:34 | `20260530193421_101d6cd3...sql` | ⚠️ Review | **Inspect** |
| 8 | 2026-05-30 20:59 | `20260530205908_32e1b2ae...sql` | Recovery patch | ✅ Re-apply |
| 9 | 2026-05-30 20:59 | `20260530205938_848917dd...sql` | Recovery patch | ✅ Re-apply |
| 10 | 2026-05-30 21:05 | `20260530210559_d5631207...sql` | Recovery patch | ✅ Re-apply |
| 11 | 2026-05-30 21:16 | `20260530211653_29406c31...sql` | Fix `sandbox_exec`-owned views (ownership + grants) | ✅ Re-apply |

**Rule of thumb:** any migration whose description mentions "fix grants", "restore policies", "ownership", or "RLS recovery" is safe and should be re-applied. Any migration that bulk-enables RLS without adding policies should be **rewritten** before being re-applied.

### Step 4 — Verify

After restore + selective re-apply, run:

```bash
npm run audit:db-access    # lists RLS-without-policies + missing grants
npm run verify:data-access # smoke-tests user vs admin read/write
```

Both must pass before pushing. The `db-access-guard.yml` CI workflow will also block the merge if regressions reappear.

### Step 5 — Commit the Re-applied Migrations

Keep the post-snapshot migration files in `supabase/migrations/` so the history is reproducible. Do **not** delete them, even the ones flagged "Inspect" — annotate them with a comment if you choose not to re-run them.

---

For background on the original incident and audit tooling, see [`docs/database-access-recovery.md`](./docs/database-access-recovery.md).

## Seven-tabs smoke test — env vars

The authenticated seven-tab Playwright smoke test (`e2e/seven-tabs-smoke.spec.ts`)
and its GitHub Actions workflow (`.github/workflows/seven-tabs-smoke.yml`) are
tunable via these env vars / repo variables — no test code changes needed.

| Variable                       | Default | Purpose                                                      |
| ------------------------------ | ------- | ------------------------------------------------------------ |
| `SEVEN_TABS_NAV_BUDGET_MS`     | `5000`  | Per-tab navigation/render budget. Analytics failures must not push any tab above this. |
| `SEVEN_TABS_MAX_ATTEMPTS`      | `2`     | Max Playwright attempts in CI (only network/timeout failures retry). |
| `SEVEN_TABS_RETRY_BACKOFF_SEC` | `5`     | Seconds to wait between retries.                             |
| `SEVEN_TABS_ARTIFACT_DIR`      | `test-results/seven-tabs` | Where `backend-errors.json` + retry logs are written. |
| `RESET_E2E_DATA`               | `1` in CI | Force a full per-user data wipe before reseeding.          |

Override in CI via repo/environment variables (Settings → Variables):

```yaml
env:
  SEVEN_TABS_NAV_BUDGET_MS: "3000"   # stricter budget
  SEVEN_TABS_MAX_ATTEMPTS:  "3"      # one extra retry slot
```

Run locally (seeds users, resets data, retries, full traces):

```sh
npm run e2e:seven-tabs
```

### Sample `backend-errors.json` (CI artifact)

The seven-tabs smoke test writes this file to `test-results/seven-tabs/backend-errors.json`
and the CI workflow validates it against an inline schema (`scripts/validate-backend-errors-json.mjs`).
Use this template as a reference for the expected `retries` schema fields:

```json
{
  "summary": {
    "totals": { "backend": 0, "analytics": 0, "blocking": 0, "fatal": 0 },
    "countsByStatus": { "401": 0, "500": 0 },
    "countsByTab": { "Sessions": 0 },
    "analyticsCountsByTab": { "Sessions": 0 },
    "tabRenderMs": { "Home": 820, "Sessions": 1240 }
  },
  "byTab": {
    "Sessions": [
      { "tab": "Sessions", "status": 500, "method": "POST", "url": "https://…/_serverFn/foo",
        "isAnalytics": false, "at": 1733250000000 }
    ]
  },
  "fatalErrors": [],
  "retries": {
    "attempts": 2,
    "entries": [
      { "step": "playwright", "attempt": 1, "rc": 1, "reason": "network-or-timeout", "action": "retry" },
      { "step": "playwright", "attempt": 2, "rc": 0, "reason": "ok",                  "action": "none"  }
    ]
  }
}
```

Tunable flaky-gate threshold (repo / environment variable):

| Variable                              | Default | Purpose                                                      |
| ------------------------------------- | ------- | ------------------------------------------------------------ |
| `SEVEN_TABS_FLAKY_TIMEOUT_THRESHOLD`  | `2`     | Per-step timeouts at or above this count flag the run as flaky (even on eventual pass). |

### Cross-run trend reports (`seven-tabs-retry-trend.mjs`)

Aggregate the `seven-tabs-retry-stats` CI artifacts across multiple runs into a
single trend report. Download artifacts into a directory (one subfolder per run,
each containing `retry-stats.json`) and point the script at it:

```sh
# Download last N runs' retry-stats artifacts into ./.trend/<run-id>/
gh run download --name seven-tabs-retry-stats --dir .trend

# Console report + machine-readable .trend/trend.json
npm run e2e:seven-tabs:trend -- .trend

# Last 20 runs, custom output path
node scripts/seven-tabs-retry-trend.mjs .trend --last 20 --out artifacts/trend.json

# Validate the generated trend.json against its schema
npm run e2e:seven-tabs:trend:validate -- .trend/trend.json
```

CLI flags / env vars:

| Flag       | Env var                   | Default                | Purpose                                                |
| ---------- | ------------------------- | ---------------------- | ------------------------------------------------------ |
| `--last N` | `SEVEN_TABS_TREND_LAST_N` | `20` (0 = full)        | Window to the last N runs (most recent).               |
| `--out P`  | `SEVEN_TABS_TREND_OUT`    | `<dir>/trend.json`     | Output path for the machine-readable trend.json.       |

Sample `trend.json`:

```json
{
  "generatedAt": "2026-06-03T10:00:00.000Z",
  "windowN": 20,
  "runsConsidered": 14,
  "runsTotal": 47,
  "top": [
    { "step": "playwright", "runs": 14, "attempts": 28, "timeouts": 9,
      "avgTimeoutRate": 0.32, "latestTimeoutRate": 0.5, "regression": true }
  ],
  "regressions": [
    { "step": "playwright", "latest": 0.5, "avg": 0.32, "runs": 14 }
  ]
}
```

CI uploads `trend.json` as the **seven-tabs-trend** artifact (90-day retention,
same policy as `seven-tabs-retry-stats`) and the workflow fails fast if it
drifts out of schema.

### `trend.json` schema

The full schema enforced by [`scripts/validate-trend-json.mjs`](./scripts/validate-trend-json.mjs)
(CI fails fast with line-by-line errors if any field is missing or the wrong type):

| Field                             | Type                | Notes                                              |
| --------------------------------- | ------------------- | -------------------------------------------------- |
| `generatedAt`                     | `string` (ISO)      | Timestamp of report generation.                    |
| `windowN`                         | `number` \| `null`  | Last N runs considered (`null` = full history).    |
| `runsConsidered`                  | `number`            | Runs included in this window.                      |
| `runsTotal`                       | `number`            | Total runs discovered under the trend dir.         |
| `top[]`                           | `object[]`          | Per-step aggregates, sorted by avg timeout rate.   |
| `top[].step`                      | `string`            | Step name (e.g. `playwright`).                     |
| `top[].runs`                      | `number`            | Runs in which this step appeared.                  |
| `top[].attempts`                  | `number`            | Total attempts across runs.                        |
| `top[].timeouts`                  | `number`            | Total timeouts across runs.                        |
| `top[].avgTimeoutRate`            | `number` (0–1)      | Mean per-run timeout rate.                         |
| `top[].latestTimeoutRate`         | `number` (0–1)      | Most recent run's timeout rate.                    |
| `top[].regression`                | `boolean`           | `true` if latest ≥ 1.5× avg and > 0.               |
| `regressions[]`                   | `object[]`          | Steps flagged as regressing.                       |
| `regressions[].step`              | `string`            | Step name.                                         |
| `regressions[].latest` / `.avg`   | `number` (0–1)      | Latest and historical avg timeout rates.           |
| `regressions[].runs`              | `number`            | Runs considered for that step.                     |

A readable Markdown report (with sparkline-style trend column) can be generated
from any `trend.json`:

```sh
# Print to stdout
npm run e2e:seven-tabs:trend:report -- .trend/trend.json

# Write to a file (e.g. $GITHUB_STEP_SUMMARY in CI)
node scripts/seven-tabs-trend-report.mjs .trend/trend.json --out .trend/trend-report.md
```

Run the whole local pipeline (generate → validate → ci-check → render report) before pushing:

```sh
npm run e2e:seven-tabs:trend:all
```

### Regression badge & GitHub Actions output

The `Generate + validate trend.json` workflow step exposes two outputs:

- `steps.trend.outputs.regressions` — integer count
- `steps.trend.outputs.has_regressions` — `true` | `false`

It also writes a [shields.io endpoint badge](https://shields.io/endpoint) JSON
to `.trend/badge/trend-badge.json` (uploaded inside the `seven-tabs-trend`
artifact). Reference it from your README badge URL once you publish it
somewhere stable (e.g. GitHub Pages or a gist):

```md
![trend](https://img.shields.io/endpoint?url=https://<your-host>/trend-badge.json)
```

### Local preflight (`e2e:seven-tabs:preci`)

Runs the full local verification pipeline before you push: checks expected
artifact paths exist, stages `retry-stats.json`, regenerates `trend.json`
(input-hash cached — instant if `retry-stats.json` / `backend-errors.json`
haven't changed), validates the schema, and runs the local CI artifact check.

```sh
npm run e2e:seven-tabs:preci             # full run (uses cache when possible)
npm run e2e:seven-tabs:preci:dry         # dry-run + strict: report only, no writes
node scripts/seven-tabs-preci.mjs --no-cache --strict
```

Flags:

| Flag         | Purpose                                                     |
| ------------ | ----------------------------------------------------------- |
| `--dry-run`  | Report what would fail without staging or regenerating.     |
| `--strict`   | Treat validator warnings (empty `top`, 0 runs) as fatal.    |
| `--no-cache` | Bypass the input-hash cache at `.trend/.cache.json`.        |

Env vars:

| Variable                      | Default                          | Purpose                                    |
| ----------------------------- | -------------------------------- | ------------------------------------------ |
| `SEVEN_TABS_ARTIFACT_DIR`     | `test-results/seven-tabs`        | Where `backend-errors.json` etc. live.     |
| `SEVEN_TABS_TREND_DIR`        | `.trend`                         | Output dir for trend artifacts + cache.    |
| `SEVEN_TABS_PRECI_SUMMARY`    | `.trend/preci-summary.md`        | Markdown summary written every run.        |
| `SEVEN_TABS_VALIDATE_STRICT`  | unset                            | Forwarded to the validator when `--strict`.|

Output locations:

- `.trend/trend.json` — regenerated trend (or reused from cache)
- `.trend/preci-summary.md` — Markdown summary (steps, validation status, missing paths, regression count, cache hit/miss + reason)
- `.trend/.cache.json` — input-hash cache (sha256 of `retry-stats.json` + `backend-errors.json`)

#### Clearing the preflight cache

When inputs look unchanged but you need to force a fresh `trend.json` (e.g. after
editing the generator or hand-tweaking a staged file), clear the cache:

```sh
npm run e2e:seven-tabs:preci:clear-cache   # removes .trend/.cache.json + .trend/trend.json
# or, equivalently:
rm -f .trend/.cache.json .trend/trend.json
```

Verify regeneration actually happened on the next run by checking the preflight
summary — the `Cache:` line should report `**miss**` with a reason such as
`no prior cache entry` or `trend.json missing`, and the `Generate trend.json`
step should NOT say `cache hit, reused trend.json`:

```sh
npm run e2e:seven-tabs:preci:clear-cache
npm run e2e:seven-tabs:preci
grep -E '^- Cache:|Generate trend.json' .trend/preci-summary.md
```

CI also runs `node scripts/seven-tabs-preci.mjs --dry-run --strict` right before
the live artifact gate. The follow-up `Annotate PR with preflight summary` step
publishes the summary into the GitHub Actions job summary, emits per-line
`::error::` annotations on the PR for any failing step / validation failure /
regression flag, and fails the check when strict validation fails or any
regressions are detected.

### Pre-push git hook

Install the optional pre-push hook so `git push` blocks on missing artifacts /
schema failures locally:

```sh
npm run install:git-hooks       # installs .git/hooks/pre-push
npm run uninstall:git-hooks     # removes it
```

The installer detects missing `git`/`npm` and prints clear errors instead of
silently writing a broken hook. To bypass the hook for a single push without
uninstalling:

```sh
SEVEN_TABS_SKIP_PREPUSH=1 git push
# or
git push --no-verify
```

## Identity surface validation (PlayerChip, social rails)

Before merging changes to `PlayerChip`, `VerifiedTick`, `EliteIdentityCard`,
or any of the three social rails (`FriendActivityRail`,
`FriendRequestsCard`, `PeopleYouMightKnowRail`), validate locally:

```sh
bash scripts/check-playerchip-sweep.sh        # tsgo + slot/exception tests + grep
node scripts/check-playerchip-story-matrix.mjs # all required stories present
bun run build-storybook                       # every story mounts cleanly
bunx playwright test e2e/social-rails-smoke.spec.ts \
                    e2e/social-rails-mobile-snapshot.spec.ts
```

The mobile spec runs at 320 / 375 / 768 / 1024 px and fails on console
errors, React warnings (key prop, hydration, `Warning:` prefix), and
unhandled promise rejections.

- **Story matrix & null-contract reference:**
  [`docs/identity-story-matrix.md`](docs/identity-story-matrix.md)
- **Sweep runbook & allowlist edits:**
  [`docs/playerchip-sweep.md`](docs/playerchip-sweep.md)

### Visual-diff provider (Chromatic ↔ Percy switch)

CI picks a provider via the `VISUAL_DIFF_PROVIDER` repo variable
(`chromatic` default, or `percy`). Set the matching secret and the other
step becomes a no-op:

| Provider    | Repo var                          | Required secret             |
| ----------- | --------------------------------- | --------------------------- |
| Chromatic   | `VISUAL_DIFF_PROVIDER=chromatic`  | `CHROMATIC_PROJECT_TOKEN`   |
| Percy       | `VISUAL_DIFF_PROVIDER=percy`      | `PERCY_TOKEN`               |

### Updating Chromatic baselines for PlayerChip

After a PR introduces an **intended** PlayerChip visual change, every
subsequent PR will diff against the now-stale baseline. To re-baseline:

```sh
# 1. Make sure main is checked out at the commit with the intended visuals.
git checkout main && git pull

# 2. Build a fresh Storybook and publish, marking changes as accepted.
rm -rf storybook-static && bun run build-storybook
CHROMATIC_PROJECT_TOKEN=<token> bunx chromatic@latest \
  --storybook-build-dir=storybook-static \
  --auto-accept-changes
```

**When to run this:** only after a deliberate visual change has merged to
`main` (new tier color, spacing tweak, new story added to the matrix).
Never run `--auto-accept-changes` on a feature branch or before review —
it silently approves every pending diff and erases the audit trail.

## Agent skills on the owner's Windows development PC

For ILWIR SPORTS issue-by-issue engineering, the owner's installed skill directory is **`C:\Users\joo\.claude\skills`** (verified on 17 Nov 2026). Inspect a relevant `<skill>/SKILL.md` before implementing rather than assuming a skill is available on every machine. Relevant existing folders include `design-taste-frontend`, `design-ux-architect`, `frontend-a11y`, `review-animations`, `motion-ui`, `spec-kit`, `speckit-bug-fix` and WorkBuddy `wb-expert-*` skills. Use frontend/a11y skills for interface changes; motion review for animations; code-review/testing and payments expertise for financial flows. Skills supplement—not override—security, RLS and repository QA guards. Do not copy secrets or machine-specific binaries into Git.

The continuous owner annotation tracker and release evidence live in `specs/036-storefront-admin-confidence/tasks.md`, `HANDOFF.md`, and the release-specific R### dossiers. Mark `source done`, `guarded`, `merged` and `live verified` separately; never mark an untested device/push/payment lifecycle as complete.

## Always-on editorial SEO / AEO / GEO and local expert-team handoff

For current architecture, source evidence, complete role contracts, safe publication budgets, product-trigger and MCP reliability milestones, read **[ILWIR SEO/AEO/GEO Autopilot operating contract](docs/agents/ILWIR_AUTOPILOT_SEO_AEO_GEO.md)**. For the owner-PC installed skill directory, use **[PC skills metadata index (1,773 recognized skills)](docs/agents/PC_SKILLS_CATALOG.md)**, refreshed locally via `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/generate-pc-skill-catalog.ps1`. The catalog is descriptive, not a server-side skill installer. WorkBuddy desktop teams shown in the owner's screenshots are *not automatically callable cloud workers*. Their roles are mapped to independent server workflows that require actual deployed implementation and receipts.

PC skill root: `C:\Users\joo\.claude\skills` (verified on the owner's Windows PC, 18 Nov 2026; local machine only). The opt-in metadata-only catalog below can be regenerated from SKILL.md frontmatter; raw third-party prompts, local credentials and private WorkBuddy personas are **not** copied into source control. Expert-team equivalents: `agent-team-orchestration`, `agent-mcp-builder`, `seo`, `marketing-seo-ops`, `marketing-content-ops`, `marketing-closed-loop-analytics-upgrade`, `marketing-agentic-search-optimizer`, `marketing-aeo-foundations`, `spec-kit`, `code-review`. Distinguish *source done* from *merged*, *Lovable imported*, *publicly deployed*, *actual agent receipts*, *Google indexed* and *signed-in QA passed*.
