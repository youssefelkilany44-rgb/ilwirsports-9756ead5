## Goal

Extract the uploaded `supabase.zip` and stage the `public_schema_and_data.sql` dump inside the repo for review only. **No migrations run, no DDL executed** — ownership blocker (`sandbox_exec`-owned objects) means we wait for Lovable support to run `REASSIGN OWNED BY sandbox_exec TO postgres` before any apply.

## Steps

1. **Copy uploads into a review-only location**
   - `code--copy user-uploads://supabase.zip /tmp/supabase.zip`
   - `code--copy user-uploads://public_schema_and_data.sql docs/db-dump/public_schema_and_data.sql`

2. **Inspect zip contents safely**
   - `unzip -l /tmp/supabase.zip` to list entries.
   - Verify no `.git/` inside before any copy into the repo.
   - Extract to `/tmp/supabase-extracted/` first.

3. **Stage extracted files under `docs/db-dump/supabase/`**
   - Mirror the `migrations/`, `functions/`, `config.toml` tree under `docs/db-dump/supabase/` (NOT under the live `supabase/` folder) so Lovable's migration runner does not auto-apply anything.
   - Skip any `.git`, `node_modules`, build artifacts.

4. **Generate a diff report (read-only)**
   - New script `scripts/db-dump-diff.mjs` that runs `supabase--read_query` style introspection against the live DB and compares:
     - tables present in dump vs live
     - types/enums present in dump vs live
     - functions present in dump vs live
     - policies present in dump vs live
   - Output `/mnt/documents/db-dump-diff-<stamp>.{json,md}` with sections: `missing_in_live`, `extra_in_live`, `ownership_blocked` (cross-referenced with the existing 130-relation sandbox list).

5. **Document the holding pattern**
   - Add `docs/db-dump/README.md` explaining:
     - what the dump is, when it was taken,
     - that nothing is applied,
     - the exact next command to run **after** support reassigns ownership (`npm run db:preflight -- --strict` then a generated additive migration),
     - link to `docs/support/reassign-sandbox-owned.sql` and `docs/database-recovery-runbook.md`.

6. **Wire convenience scripts** (no execution)
   - `package.json`: add `db:dump-diff` → `node scripts/db-dump-diff.mjs`.

## Explicitly out of scope

- Running any SQL from the dump.
- Creating a `supabase/migrations/*.sql` file from the dump (would auto-apply).
- Retrying `REASSIGN OWNED BY` — still blocked on support.
- Any app/UI changes.

## Files to create

- `docs/db-dump/public_schema_and_data.sql` (copy of upload)
- `docs/db-dump/supabase/...` (extracted zip contents, sanitized)
- `docs/db-dump/README.md`
- `scripts/db-dump-diff.mjs`

## Files to edit

- `package.json` — add `db:dump-diff` script.

Approve to extract + stage + generate the diff report, or tell me to change scope (e.g. also generate a proposed additive migration as a `.sql` file in `docs/db-dump/` for support to run).