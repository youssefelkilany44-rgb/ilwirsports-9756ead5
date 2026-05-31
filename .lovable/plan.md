## Current live database findings

- Lovable Cloud backend is reachable.
- Public objects still have an ownership blocker:
  - `130` public tables/views/materialized views are owned by `sandbox_exec`.
  - `91` public functions are owned by `sandbox_exec`.
- `88` public tables have RLS enabled with zero policies.
- Known blocked objects include `achievements`, `email_send_log`, `sessions`, `session_participants`, `session_chat_messages`, and `xp_events`.
- The requested `REASSIGN OWNED BY sandbox_exec TO postgres;` likely requires elevated database ownership privileges. I can add a support-safe script and attempt it only through the approved database path; if the platform rejects it, the script/report will give support the exact command and before/after counts.

## Implementation plan

### 1. Generate a complete missing/failing DB checklist
Create a new read-only report script, for example `scripts/db-recovery-checklist.mjs`, that connects with the existing `PG*`/`DATABASE_URL` environment and outputs JSON, CSV, HTML, and Markdown reports under `/mnt/documents` or a chosen `--out` directory.

It will list:
- Objects owned by `sandbox_exec`, grouped by table/view/function/sequence.
- Tables with RLS enabled and zero policies.
- Existing policy counts per table.
- Missing expected Data API grants for `authenticated` and `service_role`.
- Ownership-sensitive blocked migration categories:
  - RLS policy restore
  - email infrastructure setup
  - match lifecycle migrations
  - function/trigger replacement migrations
- Explicit next migration order:
  1. ownership reassignment
  2. email infrastructure setup rerun
  3. RLS policy restore
  4. match lifecycle hardening
  5. read/write verification

### 2. Add migration preflight checks
Create `scripts/migration-preflight-db.mjs` that fails fast before any policy restore or ownership-sensitive migration.

Checks:
- Abort if any target public object is still owned by `sandbox_exec`.
- Abort if a migration tries to create/replace policies on tables not owned by the migration role.
- Warn/fail for RLS-enabled tables with zero policies.
- Verify `authenticated` and `service_role` table grants are present.
- Accept optional flags such as `--strict`, `--tables=achievements,email_send_log`, and `--out=...`.

Wire this into `package.json` as a script such as:
- `preflight:db-migrations`

### 3. Add support-safe ownership reassignment tooling
Create a support-safe script, for example `scripts/support-reassign-owned.mjs`, plus a plain SQL companion in `docs/support/reassign-sandbox-owned.sql`.

Safety behavior:
- Default mode is dry-run: prints exactly what would change.
- `--execute` requires an explicit environment guard such as `ALLOW_OWNERSHIP_REASSIGN=1`.
- Before execution, it records counts of `sandbox_exec`-owned tables, views, sequences, and functions.
- It runs:
  - `REASSIGN OWNED BY sandbox_exec TO postgres;`
- After execution, it reports:
  - objects still owned by `sandbox_exec`
  - objects newly owned by `postgres`
  - any permission failure message in support-ready wording
- If the connection lacks privileges, it exits with a clear “support/elevated DB role required” result instead of continuing.

### 4. Add role-based read/write verification after reassignment
Extend the existing `scripts/verify-user-admin-data-access.mjs` or add `scripts/verify-db-role-access.mjs` for post-repair checks.

It will verify representative role behavior:
- `anon`: can only access intended public/read-only surfaces.
- normal authenticated user: can read/write only their own user-scoped data.
- admin authenticated user: can read admin diagnostics and operational tables.
- service role/admin backend: can read repair-critical tables like `email_send_log`, sessions, payments, and audit logs.

For dangerous tables, the script will use safe read checks or temporary rows that it immediately removes.

### 5. Create DB health report for remaining blockers
Create `scripts/db-health-report.mjs` that combines the checklist/preflight output into one report:
- ownership summary
- missing RLS policies summary
- grants summary
- functions/views with non-standard owners
- exact migrations still blocked and why
- exact post-reassignment commands to run next

Add a package script such as:
- `report:db-health`

### 6. Update docs/runbook
Update the existing recovery docs so the flow is unambiguous:

```text
1. Run db recovery checklist.
2. Run migration preflight.
3. Run support ownership reassignment with elevated permissions.
4. Confirm zero sandbox_exec-owned objects remain.
5. Rerun Cloud Emails setup.
6. Apply RLS policy restore.
7. Apply match lifecycle migrations.
8. Run role read/write verification.
9. Generate final DB health report.
```

## Validation

After implementation I will run the read-only scripts against the current backend and generate the first DB health/checklist report. If the ownership reassignment command is still blocked by privileges, the report will clearly show that the only remaining action is elevated support execution of the generated support-safe script.