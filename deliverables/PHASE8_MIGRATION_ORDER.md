# Spec 014 — Production Migration Order & Transaction Boundary (owner packet)

Status: **NOT APPLIED** — derive-only. No production SQL was run against any
database while producing this document. All ordering facts below come from the
committed files on branch `implement/014-final-public-release-closure`
(`git diff --name-only 14cc53caf..HEAD -- supabase/migrations/`).

Baseline assumption: production is at `main` = `14cc53caf2ebe082d0276e98b43f4b15a538208b`.
Apply the branch's migrations **in filename order** (Supabase applies by the
timestamp prefix). Every file is forward-only; all but one are purely
additive — the single exception is #5, which **deliberately deletes** bounded
telemetry rows (`session_views` older than 180 days, function + one-shot +
guarded cron + index). That deletion is policy-gated, telemetry-only, and
pinned by `db-load-guards.test.ts` to touch no other table. The earlier
packet claim "nothing here is destructive" was inaccurate and is corrected
here (RISK-F, 2026-09-23).

## Ordered apply list (exact)

| # | File | What it does | Transaction note |
|---|---|---|---|
| 0 | `20260914114611_9e70aca5-…sql` | Pre-existing draft already implied by earlier work; included here because the diff shows it ahead of the repair set on this branch. Verify it is already applied before re-running (see §Verify). | No enum change. Safe in one transaction. |
| 1 | `20260921090000_support_notification_fanout_repair.sql` | Adds `notification_category` value `'support'`, replaces the support fan-out trigger, adds the redaction helper. | **⚠ ENUM HAZARD — see §Boundary. Must be its OWN transaction.** |
| 2 | `20260921093000_purchase_emission_claim.sql` | Purchase emission claim. | No enum change. Independent transaction. |
| 3 | `20260922090000_public_variant_available_restore.sql` | Restores `available` on the public variant view (fixes the oversell regression). | No enum change. Depends on #0's view definition existing. |
| 4 | `20260922091000_sessions_grant_self_maintaining.sql` | Revokes table SELECT, then grants a **column allowlist excluding `qr_token`** (built at apply time from `information_schema`), then re-asserts the `qr_token` column REVOKE. **No table-level SELECT is ever granted** (see §Astra P1 repair below). | No enum change. May be applied in the same transaction as #3 if desired, but keep separate for clean rollback. |
| 5 | `20260922092000_telemetry_retention_session_views.sql` | Prunes `session_views` > 180 d: function + one-shot + guarded cron + index. **DESTRUCTIVE (bounded): deletes telemetry rows older than 180 d; no other table touched.** | No enum change. Independent transaction. |
| 6 | `20260923090000_order_entitlements_fulfilment_binding.sql` | P1-1: server-owned immutable `order_entitlements` binding + `fulfil_order_entitlement` CAS RPC; webhook consumes ONLY the binding, never `orders.notes`. | No enum change. Independent transaction. MUST apply before any webhook code that calls the RPC (code is already on the branch). |
| 7 | `20260923091000_attendance_challenge_p1_repair.sql` | P1-3: mint refuses attended rows + enforces check-in window; consume rejects NULL mode, gates unlock before early-return, admits active co-hosts; token accessor shares the co-host rule. Forward-only re-issue (CREATE OR REPLACE); also carries the two table-qualification liveness fixes. | No enum change. Independent transaction. |
| 8 | `20260923092000_membership_recurring_p1_repair.sql` | P1-4: `provider_outcome_proven_absent` marker + `mark_intent_provider_absent` RPC; claim re-issued (stale OTHER-lane release gated on proven absence; sibling loop refuses instead of auto-demoting). Forward-only. | No enum change. Independent transaction. |
| 9 | `20260923093000_restock_purchase_snapshot_repair.sql` | RISK-D: `restock_order_items` re-issued snapshot-first (purchase `commerce_quote` line authority; legacy NULL-quote fallback preserved). Forward-only (CREATE OR REPLACE). | No enum change. Independent transaction. |

Ordering constraints that are real:
- **#0 before #3** — `20260922090000` restores `available` onto the view that
  `20260914114939` recreated; the base view must exist first.
- **#1 is order-independent of the rest**, but must not be co-transacted with
  any statement that *consumes* the `'support'` value.
- **#6–#9 after #0–#5, in filename order** — the repairs reference objects
  from earlier files (`orders`, `notification_category` domain, commerce
  snapshot columns). They are mutually independent of each other.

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

PostgreSQL refuses to *execute* an enum value added in the *same transaction*
that added it; the executing reference raises:

```
ERROR: unsafe use of new value "support" of enum type notification_category
HINT: New enum values must be committed before they can be used.
```

Reproduced 2026-09-23 on a real Postgres engine (PGlite transcript; the
failing error string is byte-identical to the documented server error):

- `BEGIN;` + DO-block (`ADD VALUE`) + `CREATE FUNCTION` (body contains the
  casts) + trigger create + **fire the trigger** (insert a support message)
  → `FAILED: unsafe use of new value "support" of enum type
  notification_category`. The `CREATE FUNCTION` itself succeeds — casts inside
  a function body are **not evaluated at DDL time** (Astra's note is correct
  on this narrow point) — but the first *execution* in the same transaction
  fails and aborts the whole transaction.
- Autocommit per statement (DO-block commits, then the rest) + fire →
  `FIRED OK`. This is the supported path.

The file has **no explicit `BEGIN;`/`COMMIT;`** (`BEGIN;`=0, `COMMIT;`=0), so
the boundary is whatever the apply tool chooses:

- **`psql -f` without `-1`** → autocommit per statement. Safe as-is.
- **`supabase db push` (current CLI)** → applies a migration file as **one
  transaction per file** (both CLIs do this; cf. Supabase CLI pg-delta
  `4407659`: "both CLIs apply a migration file as one transaction"). The
  earlier packet claim "db push autocommits per statement, no splitting
  needed" was **wrong** and is corrected here (RISK-F/G, 2026-09-23). Under
  `db push` the file's own DDL still applies cleanly (nothing *executes*
  the value during apply), but the split remains REQUIRED because (a) any
  same-transaction execution — a verification `SELECT`, a concatenated
  multi-file runner, or live app traffic firing the support trigger while
  the push transaction is open — fails with `unsafe use of new value`, and
  (b) the failure aborts the whole file transaction.
- **Any wrapper that sends the whole file as ONE transaction** (some
  migration runners and `psql -1`) → same hazard on any same-txn execution.

### Required owner procedure for file #1

Run it as its own unit, split at minimum into two committed steps (the split
is REQUIRED under `db push`, not optional):

1. Step A (own transaction): apply everything **up to and including** the
   `ALTER TYPE … ADD VALUE 'support'`.
2. **COMMIT.**
3. Step B (own transaction): apply the remainder (the trigger function
   `CREATE OR REPLACE` and the grant/restore statements).

Do **not** apply `20260921090000` via a single-transaction runner without
this split. `psql -f` without `-1` is the only no-split path.

Idempotency: the `ALTER TYPE` is guarded by `IF NOT EXISTS` and the surrounding
`DO $$ … EXCEPTION WHEN duplicate_object … $$` block, so re-running Step A after
a partial failure is safe. The later `CREATE OR REPLACE` statements are
re-runnable. A second run of the whole file is therefore safe.

## Astra P1 repair — sessions.qr_token effective privilege (2026-09-23)

**Finding (P1, real, live-reproducible):** the original body of file #4 was:

```sql
GRANT SELECT ON public.sessions TO anon, authenticated;
REVOKE SELECT (qr_token) ON public.sessions FROM anon, authenticated, public;
```

and its own comment claimed "No privilege widened today" and "qr_token stays
revoked". **That was false.** PostgreSQL evaluates table privileges and column
privileges as **independent ACL entries** (docs 5.8 "Privileges": a table-level
`SELECT` "allows SELECT from any column"). A later column-level `REVOKE`
removes only the column ACL; it does **not** subtract a column from an existing
table-level grant. So `qr_token` stayed selectable wherever RLS permitted the
row — and RLS is a row boundary, never a column secrecy mechanism.

Reproduced on a disposable `postgres:16` before the repair:

```
has_column_privilege('anon','public.sessions','qr_token','SELECT') = true
SET ROLE anon; SELECT qr_token FROM public.sessions;  -> LEAKED: SUPER-SECRET-TOKEN
```

**Strategy: EDIT_UNAPPLIED.** File #4 was introduced on this branch (commit
`c55b0c845`); it exists in **neither** `main` nor `origin/main`, and it was
**never applied to any shared or persistent environment** (this packet is
derive-only; `POSTGRES=NOT APPLIED`). Repo convention permits amending a PR's
own unapplied migration (`424aad0ed` did exactly that). So the file body was
corrected in place rather than adding a forward-repair migration.

**Repair:** revoke table `SELECT`, grant a column allowlist excluding
`qr_token` (generated at apply time from `information_schema`, mirroring
`20260915063958`), then re-assert the column `REVOKE` as belt-and-braces. No
table-level grant is issued at any point.

Note the design principle: this is **not** "every future sessions column is
automatically public". A future column could itself be sensitive, so new
columns require explicit privilege classification. Security wins over automatic
readability.

**Proof (disposable `postgres:16-alpine`, real privilege evaluation):**
`src/test/sessions-effective-privilege-postgres.test.ts` (7 tests, incl. a
control that fails-closed on the old unsafe body) and
`src/test/sessions-authorized-qr-path-postgres.test.ts` (5 tests). Effective
result: `has_table_privilege(anon|authenticated, sessions, SELECT) = false`,
`has_column_privilege(..., 'qr_token', 'SELECT') = false`, safe columns `true`,
role-scoped `SELECT qr_token` → `permission denied`.

## Verify after each file

```sql
-- #1 committed value present (proves the ALTER committed before use)
SELECT 'support' = ANY(enum_range(NULL::public.notification_category)::text[]);
-- #3 availability restored (expect the sellable number, not NULL)
SELECT available FROM public.store_public_product_variants LIMIT 5;
-- #4 token column no longer selectable by anon/authenticated AND no table grant
SELECT has_table_privilege('anon','public.sessions','SELECT');                      -- expect f
SELECT has_column_privilege('anon','public.sessions','qr_token','SELECT');           -- expect f
SELECT has_column_privilege('authenticated','public.sessions','qr_token','SELECT');  -- expect f
SELECT has_column_privilege('anon','public.sessions','id','SELECT');                 -- expect t
-- #4 authorized QR path still works (as the host): expect the token, not an error
SELECT public.get_session_qr_token('<session-uuid>');
-- #5 retention function + index exist
SELECT proname FROM pg_proc WHERE proname = 'prune_session_views_180d';
-- #6 binding table + claim RPC exist
SELECT to_regclass('public.order_entitlements');
SELECT proname FROM pg_proc WHERE proname = 'fulfil_order_entitlement';
-- #7 mint refuses attended rows (expect invalid_status_transition), NULL mode refused
-- #8 marker column + RPC exist; stale OTHER-lane without marker holds
SELECT column_name FROM information_schema.columns
 WHERE table_name = 'membership_billing_intents' AND column_name = 'provider_outcome_proven_absent';
SELECT proname FROM pg_proc WHERE proname = 'mark_intent_provider_absent';
-- #9 snapshot-first restock (fixture: snapshotted stock line restores even after catalogue flips digital)
```

## Rollback posture

Forward-only by design. `ADD VALUE` cannot be undone without creating a new
enum type and rewriting every dependent column — that is intentionally out of
scope for a rollback. Files #6–#9 are `CREATE TABLE IF NOT EXISTS` /
`CREATE OR REPLACE` / additive `ADD COLUMN IF NOT EXISTS` and can be rolled
back by re-applying the prior object definition from `main` (each file carries
its own ROLLBACK block). If #1 must be undone, the support category is simply
left in the enum unused; the trigger can be reverted by re-applying the
pre-`20260921090000` trigger body. **#5's telemetry deletion is not
recoverable by rollback** — rows older than 180 days are gone by design
(policy-gated); do not apply #5 until that retention is accepted.

## Evidence bundled with this packet

- Disposable PG16 proofs (recorded in HANDOFF.md 2026-09-23): `available`
  absent after `20260914114939`, exact after restore (10−4=6, 1−1=0, 5−0=5);
  retention pruned 4→3 rows on the >180 d boundary.
- Enum/`BEGIN;`/`COMMIT;` counts above were read directly from the committed
  files (probe output: `BEGIN=0 COMMIT=0`, `enumAdd=1`).
- P1/RISK-D repair proofs (2026-09-23, real Postgres engines; Docker daemon
  was down so PGlite carried the runtime evidence, docker suites re-prove in
  CI): order-entitlement claim transcript (NO_BINDING → FIRST_CLAIM ok →
  SECOND_CLAIM already_fulfilled; MUTATE_REFUSED; CLIENT_INSERT_REFUSED);
  challenge repair transcript (OLD attended/future mint MINTED → NEW refused;
  NULL-mode/co-host/revoked/replay/locked/token-outsider matrix green);
  recurring transcript (OLD stale OTHER-lane `failed` without proof + stale
  ledger `needs_review` → NEW lane holds without marker, releases with it,
  no demote, marker CAS-guarded); restock transcript (OLD flip-to-digital
  n=0 / flip-to-physical phantom n=1 → NEW n=1/n=0; legacy fallbacks intact;
  latch intact); enum transcript (ONE_TXN_FIRE `unsafe use of new value
  "support"` → SPLIT_TXN_FIRE ok).
- RISK-F correction: the "nothing destructive" claim is withdrawn — #5
  deletes bounded telemetry (see table row #5). RISK-G verdict: the split-run
  instruction is RETAINED on reproduced evidence (same-txn execution fails);
  Astra's narrow note (DDL-time casts are inert) is confirmed and documented;
  the `db push` autocommit escape hatch is REMOVED (current CLI wraps one
  transaction per file).
