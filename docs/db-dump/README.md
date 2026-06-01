# Database dump — review only

Staged from the user's `supabase.zip` + `public_schema_and_data.sql` upload.
**Nothing here is applied automatically.** This folder is intentionally
outside the live `supabase/` directory so Lovable's migration runner does
not pick anything up.

## Contents

- `public_schema_and_data.sql` — full `pg_dump` of the `public` schema
  (~37.8k lines, schema + data).
- `supabase/config.toml` — project ref from the dump.
- `supabase/migrations/` — 154 historical migration files.

## Why nothing is being applied yet

The project's `public` schema currently contains ~130 relations and
~91 functions owned by `sandbox_exec`. Any `CREATE OR REPLACE`,
`ALTER`, `DROP`, `CREATE POLICY`, or ownership change against those
objects fails with:

```
ERROR: 42501: must be owner of <object>
```

The Lovable Cloud `postgres` role cannot reassign these to itself
(only a superuser can), so we are blocked on support.

## Required support action

Have Lovable support run, as a superuser on project
`mvsmlwgemeyhdeaecimf`:

```sql
REASSIGN OWNED BY sandbox_exec TO postgres;
```

Full script: [`docs/support/reassign-sandbox-owned.sql`](../support/reassign-sandbox-owned.sql)

## After support clears the blocker

1. `npm run db:health-report` — confirm 0 sandbox-owned objects.
2. `npm run db:dump-diff` — compare this dump against the live DB,
   produces `/mnt/documents/db-dump-diff-<stamp>.{json,md}`.
3. Review the diff and hand-pick the additive items (missing tables,
   types, functions, policies, grants) into a NEW migration file in
   the live `supabase/migrations/` folder via the migration tool.
4. `npm run db:preflight -- --strict` before applying.
5. Run the new migration through the standard approval flow.

Do **not** copy `docs/db-dump/supabase/migrations/*.sql` wholesale into
the live `supabase/migrations/` folder — those 154 files are the project's
own history and would re-run.

## Related runbooks

- [`docs/database-recovery-runbook.md`](../database-recovery-runbook.md)
- [`docs/database-recovery-rollback.md`](../database-recovery-rollback.md)
- [`docs/match-lifecycle-ownership-blocker.md`](../match-lifecycle-ownership-blocker.md)
