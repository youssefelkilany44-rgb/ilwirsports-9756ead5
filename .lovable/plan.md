
## What's actually missing

I diffed your uploaded `public-schema.sql` dump against the live database:

| Object | Dump | DB | Status |
|---|---|---|---|
| Tables | 127 | 141 | ✅ All present (DB has extras) |
| Types (enums) | all | all | ✅ Present |
| Functions | all | all | ✅ Present |
| Views | all | all | ✅ Present |
| Triggers | 55 | 62 | ✅ Present |
| Indexes | 144 | 355 | ✅ Present |
| **RLS Policies** | **299** | **66** | ❌ **233 missing across 88 tables** |
| Seed data (achievements, sports, duas, …) | rows | rows | ✅ Present |

So the only real gap is **Row Level Security policies**. This matches `docs/database-access-recovery.md` which already documents the symptom: 88 public tables have RLS enabled but zero policies, which means logged-in users get "permission denied" on most reads/writes even though grants are in place.

## Plan

1. **Extract** every `CREATE POLICY ... ON public.<table> ...;` statement from `/tmp/schema.sql` (the dump you uploaded).
2. **Filter** to only the policies for tables/policy-names that are currently missing in `pg_policies` — this keeps the migration idempotent and avoids "policy already exists" errors on the 66 already-present ones.
3. **Wrap** each in a guarded block:
   ```sql
   DROP POLICY IF EXISTS "<name>" ON public.<table>;
   CREATE POLICY "<name>" ON public.<table> ...;
   ```
   so re-running is safe.
4. **Submit one migration** containing all missing policies (grouped by table for readability). No table/column/function changes — policies only.
5. **Verify** after apply:
   - `pg_policies` count should jump from 66 → ~299.
   - Re-run `node scripts/audit-db-rls-grants.mjs` — the "RLS_ENABLED_ZERO_POLICIES" finding should drop to 0.
6. **Smoke test** as a logged-in user: profile read, prayer log create, session list. Confirm the "permission denied" wall is gone.

## What I will NOT change

- No table drops or column changes (your live DB has 14 extra tables I'll leave alone).
- No seed data inserts (all reference tables already populated).
- No function/trigger/grant rewrites.
- No app code edits — this is database-only.

## Out of scope (separately tracked)

- The `match-lifecycle` ownership blocker (`sandbox_exec` owner issue) documented in `docs/match-lifecycle-ownership-blocker.md` — that's a support-only fix, unrelated to missing policies.
- The Supabase Send Email Hook activation — separate workflow.

Approve this and I'll generate and submit the policy-restore migration.
