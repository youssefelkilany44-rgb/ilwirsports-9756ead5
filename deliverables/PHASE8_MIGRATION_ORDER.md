# Spec 014 — Production Migration Order & Transaction Boundary (owner packet)

Status: **NOT APPLIED** — derive-only. No production SQL was run against any
database while producing this document. All ordering facts below come from the
committed files on branch `implement/014-final-public-release-closure`
(`git diff --name-only 14cc53caf..HEAD -- supabase/migrations/`).

Baseline assumption: production is at `main` = `14cc53caf2ebe082d0276e98b43f4b15a538208b`.
Apply the branch's migrations **in filename order** (Supabase applies by the
timestamp prefix). Nothing here is destructive; every file is forward-only.

## Ordered apply list (exact)

| # | File | What it does | Transaction note |
|---|---|---|---|
| 0 | `20260914114611_9e70aca5-…sql` | Pre-existing draft already implied by earlier work; included here because the diff shows it ahead of the repair set on this branch. Verify it is already applied before re-running (see §Verify). | No enum change. Safe in one transaction. |
| 1 | `20260921090000_support_notification_fanout_repair.sql` | Adds `notification_category` value `'support'`, replaces the support fan-out trigger, adds the redaction helper. | **⚠ ENUM HAZARD — see §Boundary. Must be its OWN transaction.** |
| 2 | `20260921093000_purchase_emission_claim.sql` | Purchase emission claim. | No enum change. Independent transaction. |
| 3 | `20260922090000_public_variant_available_restore.sql` | Restores `available` on the public variant view (fixes the oversell regression). | No enum change. Depends on #0's view definition existing. |
| 4 | `20260922091000_sessions_grant_self_maintaining.sql` | Table `GRANT` + `qr_token REVOKE` after the frozen column-list grant. | No enum change. May be applied in the same transaction as #3 if desired, but keep separate for clean rollback. |
| 5 | `20260922092000_telemetry_retention_session_views.sql` | Prunes `session_views` > 180 d: function + one-shot + guarded cron + index. | No enum change. Independent transaction. |

Ordering constraints that are real:
- **#0 before #3** — `20260922090000` restores `available` onto the view that
  `20260914114939` recreated; the base view must exist first.
- **#1 is order-independent of the rest**, but must not be co-transacted with
  any statement that *consumes* the `'support'` value.

## Transaction boundary (the `20260921090000` enum hazard)

`20260921090000_support_notification_fanout_repair.sql` performs:

```sql
-- line 32 (inside a DO block)
ALTER TYPE public.notification_category ADD VALUE IF NOT EXISTS 'support';
```

and then **uses that value later in the same file**:

```sql
-- line 106
'support'::public.notification_category,
-- line 130
'support'::public.notification_category,
```

PostgreSQL refuses to use an enum value added in the *same transaction* that
added it; the second reference raises:

```
ERROR: unsafe use of new value "support" of enum type notification_category
HINT: New enum values must be committed before they can be used.
```

The file has **no explicit `BEGIN;`/`COMMIT;`** (`BEGIN;`=0, `COMMIT;`=0), so
the boundary is whatever the apply tool chooses:

- **Supabase CLI / `supabase db push` / psql with autocommit** → each statement
  is its own transaction. The `ALTER TYPE` commits, then the later `'support'`
  casts succeed. **This is the supported path.**
- **A wrapper that sends the whole file as ONE transaction** (some migration
  runners and `psql -1`) → both casts fail and the whole file rolls back.

### Required owner procedure for file #1

Run it as its own unit, split at minimum into two committed steps:

1. Step A (own transaction): apply everything **up to and including** the
   `ALTER TYPE … ADD VALUE 'support'`.
2. **COMMIT.**
3. Step B (own transaction): apply the remainder (the trigger function
   `CREATE OR REPLACE` and the grant/restore statements).

If the owner's tool already autocommits per statement, no splitting is needed —
but do **not** wrap `20260921090000` in a single-transaction runner.

Idempotency: the `ALTER TYPE` is guarded by `IF NOT EXISTS` and the surrounding
`DO $$ … EXCEPTION WHEN duplicate_object … $$` block, so re-running Step A after
a partial failure is safe. The later `CREATE OR REPLACE` statements are
re-runnable. A second run of the whole file is therefore safe.

## Verify after each file

```sql
-- #1 committed value present (proves the ALTER committed before use)
SELECT 'support' = ANY(enum_range(NULL::public.notification_category)::text[]);
-- #3 availability restored (expect the sellable number, not NULL)
SELECT available FROM public.store_public_product_variants LIMIT 5;
-- #4 token column no longer selectable by anon/authenticated
--    (expect a permission error, NOT an empty result set)
-- #5 retention function + index exist
SELECT proname FROM pg_proc WHERE proname = 'prune_session_views_180d';
```

## Rollback posture

Forward-only by design. `ADD VALUE` cannot be undone without creating a new
enum type and rewriting every dependent column — that is intentionally out of
scope for a rollback. Every other file is `CREATE OR REPLACE` / additive and can
be rolled back by re-applying the prior object definition from `main`. If #1
must be undone, the support category is simply left in the enum unused; the
trigger can be reverted by re-applying the pre-`20260921090000` trigger body.

## Evidence bundled with this packet

- Disposable PG16 proofs (recorded in HANDOFF.md 2026-09-23): `available`
  absent after `20260914114939`, exact after restore (10−4=6, 1−1=0, 5−0=5);
  retention pruned 4→3 rows on the >180 d boundary.
- Enum/`BEGIN;`/`COMMIT;` counts above were read directly from the committed
  files (probe output: `BEGIN=0 COMMIT=0`, `enumAdd=1`).
