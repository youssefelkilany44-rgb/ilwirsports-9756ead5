# Zero-Policy Snapshot — `rls-audit-cloud` workflow

Audits every RLS-enabled `public.*` table via the `rls-policy-audit` edge
function and flags zero-policy regressions against
[`scripts/rls-allowlist.json`](./rls-allowlist.json).

## Artifacts (per run)

| Artifact | File | Purpose |
| --- | --- | --- |
| `rls-audit-cloud-snapshot` | `zero-policy-snapshot.json` | Programmatic diff (full table list + policy counts) |
| `rls-audit-cloud-snapshot` | `zero-policy-snapshot.csv`  | Spreadsheet review |
| `rls-audit-cloud-snapshot` | `zero-policy-snapshot.md`   | PR comment body |
| `rls-audit-cloud-snapshot` | `zero-policy-trend.html`    | Self-contained trend chart |
| `rls-audit-cloud-history`  | `zero-policy-history.jsonl` | Append-only history (90d retention) feeding the chart |

The PR sticky comment (header `rls-audit-cloud`) links to both the current
and baseline artifact downloads.

## Env vars (configurable, no code changes required)

| Var | Default | Effect |
| --- | --- | --- |
| `FAIL_ON_REGRESSION` | `false` (workflow) / `true` (script) | When `true`, the script exits 1 if regressions exceed the threshold |
| `REGRESSION_THRESHOLD` | `0` | Max allowed non-allowlisted zero-policy tables before failing |
| `ALLOWLIST_PATH` | `scripts/rls-allowlist.json` | Tables intentionally without RLS policies (service-role only) |
| `BASELINE_PATH` | _unset_ | Path to previous `zero-policy-snapshot.json` for diff |
| `HISTORY_PATH` | _unset_ | Path to JSONL history file (appended on each run) |
| `BASELINE_RUN_URL` | _unset_ | URL inserted into the PR comment for the baseline artifact |
| `SLACK_DB_MIGRATION_WEBHOOK` | _unset_ | When set, posts Slack alerts on **new** or **resolved** regressions (with policy counts per newly-regressed table) |

Tune `FAIL_ON_REGRESSION` / `REGRESSION_THRESHOLD` / `ALLOWLIST_PATH` via
repo/org **Variables** or the `workflow_dispatch` form — no code edits.

The script prints the resolved values at the top of every run:

```
── zero-policy-snapshot config ─────────────────────────────
  FAIL_ON_REGRESSION   = false
  REGRESSION_THRESHOLD = 0
  ALLOWLIST_PATH       = /…/scripts/rls-allowlist.json
  BASELINE_PATH        = /…/baseline/zero-policy-snapshot.json
  HISTORY_PATH         = /…/db-audit-results/zero-policy-history.jsonl
  SLACK notifications  = enabled
─────────────────────────────────────────────────────────────
```

## Required repo secrets

| Secret | Source |
| --- | --- |
| `AUDIT_FN_URL` | `https://<project-ref>.functions.supabase.co/rls-policy-audit` |
| `RLS_AUDIT_TOKEN` | Edge function secret of the same name |
| `SLACK_DB_MIGRATION_WEBHOOK` | _(optional)_ Slack incoming webhook URL |
