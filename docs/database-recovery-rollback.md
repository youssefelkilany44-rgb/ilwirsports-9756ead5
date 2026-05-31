# Database Recovery — Rollback Plan

Reverse procedure for the RLS policy restore and Data API grant top-up.
Run this only when post-migration verification (`npm run verify:db-roles`)
fails and you need to return to the pre-migration state.

## When to roll back

Roll back if any of the following happen after the forward migration:

- `npm run verify:db-roles` reports a previously-passing role/path now denied.
- The app surfaces blanket "permission denied" errors that did not exist before.
- A policy is found to leak data across users (e.g. `USING (true)` slipped in).
- Triggers begin to fail with `42501` on writes that previously succeeded.

Do **not** roll back simply because some tables are still owned by
`sandbox_exec` — that is a separate, support-only step (M1 in the
blocked-migration report).

## Step-by-step

### 1. Snapshot current state

```bash
npm run db:health-report
npm run db:blocked-report
# capture both JSON files for the postmortem
```

### 2. Notify

Post in `#db-migrations` Slack: "Starting RLS+grants rollback on
`mvsmlwgemeyhdeaecimf` — reason: <one line>".

The migration scripts auto-notify when `SLACK_DB_MIGRATION_WEBHOOK` is set.

### 3. Revert policies

```bash
psql -f docs/support/rollback-rls-and-grants.sql
```

The file is structured as `DROP POLICY IF EXISTS` statements so it is
idempotent and safe to re-run. Expand the policy list from
`/tmp/policies.sql` (forward source of truth) before executing.

### 4. Revert grants

The same file contains the matching `REVOKE` block. Uncomment only the
rows whose grants you actually need to undo — leaving valid grants in
place will not cause harm.

### 5. (LAST RESORT) revert ownership

Do **not** run `REASSIGN OWNED BY postgres TO sandbox_exec` unless a
support engineer explicitly asks for it — it re-blocks every downstream
migration. The command is present in the rollback SQL file, commented
out, for completeness only.

### 6. Re-verify

```bash
npm run verify:db-roles
npm run db:health-report
npm run db:blocked-report
```

All three must complete without crashing. The role-verify script may
exit non-zero — that is expected, because rollback restores the
pre-fix denial behaviour. Compare its output to the pre-migration
snapshot from step 1.

### 7. Notify completion

Post the rollback summary (duration, policies dropped, grants
revoked) in `#db-migrations`. If `SLACK_DB_MIGRATION_WEBHOOK` is set,
the scripts post automatically.

## Recovery from a botched rollback

If step 3 partially completes and leaves the database in a mixed
state:

1. Re-run `psql -f docs/support/rollback-rls-and-grants.sql` — every
   statement is idempotent.
2. If it still fails, restore from the latest Lovable Cloud database
   backup (Cloud → Database → Backups) — backups are taken
   automatically before every migration apply.
3. Open a support ticket including the JSON outputs from step 1 and
   the failing SQL line.

## Related docs

- [Forward runbook](./database-recovery-runbook.md)
- [Match-lifecycle blocker](./match-lifecycle-ownership-blocker.md)
- [Forward SQL](./support/reassign-sandbox-owned.sql)
