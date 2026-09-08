# Commerce Migration Review - 2026-09-07

Status: MIGRATION PRECHECK FAIL; NOT APPROVED TO APPLY.
Continues CK-01/CK-06/CK-07 and Spec 011 T008-T012. No pricing policy changed.

## Current Root Precheck

Muse commits e8def831f, 91b9bda64 and 95e870e89 are present in the verified remote
branch; their complete diff was reviewed. The fourth candidate migration is
`20260907040000_products_public_read_anon.sql`. Its row filters pass executed RLS
tests, but it exposes raw `products.metadata`. The MCP importer writes
`imported_from`, `import_attempts`, `source_image_rights` and `trace_id` there
(`src/lib/mcp/tools/import-product-url-as-draft.ts:142`); staff product upsert also
accepts arbitrary metadata. Public PDP uses `*`. A JS projection alone cannot
protect direct REST access. Do not apply this policy until the database public
field/metadata boundary and all dependent readers are verified.

`node scripts/verify-commerce-migrations.mjs --release-precheck` currently fails
with `PUBLIC_CATALOGUE_EXPOSES_INTERNAL_METADATA`. This unresolved assertion is
deliberate release evidence, not a skipped or waived requirement.

The production cron is confirmed to invoke `release_expired_reservations()` as
postgres without a JWT. The expanded harness reproduced
`COMMERCE_ORDER_SERVER_ONLY`, then migration 3 fixed it using a function-scoped
service claim and explicit service-only execution grants. Normal/exception exits
restore the prior claim; paid orders survive and expired stock releases once.
The quote guard was not relaxed. Function-scoped SET restoration follows the
[PostgreSQL CREATE FUNCTION contract](https://www.postgresql.org/docs/17/sql-createfunction.html).

Fresh read-only production counts: 48 orders, 14 payments (latest Aug 27),
12 products / 4 public, zero active legacy pending/pending-review holds at the
time of inspection. Current pricing, commission, sweeper and other order trigger
definitions were inspected. This is not a production migration or payment proof.

## Reviewed And Corrected

- Quote, stock reservation, promo usage and welcome claim now finalize in one
  transaction. A stock failure rolls all benefits back. The quote's inventory
  policy determines the hold, consumption and release, not mutable product flags.
- Quoted order money, owner, guest token/email and payment mode cannot change.
  Authenticated direct order updates cannot bypass the trusted server boundary.
- Legacy competition orders without merchandise/reservations retain their paid
  transition. Paid merchandise is not consumed twice on status replay.
- Guest payment inserts no longer require a fabricated user. The ledger owner
  must match the quoted order. A ready payment attempt requires a ledger row;
  a retry rechecks current payability before returning its URL.
- Anonymous/authenticated roles cannot finalize quotes, create/complete payment
  attempts, or call the private stock helper. Standalone legacy promo counter
  RPCs no longer let arbitrary authenticated callers release other orders' usage.
- The three candidate migration files can replay in order without recreating
  existing tables, policies, constraints or triggers destructively.

## Executed Evidence

`node scripts/verify-commerce-migrations.mjs`: 28 SQL behavior cases passed.
Runs the actual four migrations twice against a disposable PGlite 0.5.8 database.
The existing atomic promo redemption/release migration is also executed, not mocked.
The fixture begins without commerce_quote and with payments.user_id NOT NULL.
Every expected failure uses a savepoint and asserts the actual database exception.
48 synthetic historical orders and 14 payments are unchanged after apply/replay;
they exercise row-shape preservation, not all production data combinations.
70 targeted unit tests pass. The earlier full result completed with 5,738 passed,
zero failed and 180 pending; branch movement during execution prevents exact SHA attribution.

The harness covers guest ownership and role denial, line/money tampering, atomic
rollback, promo caps/release, welcome claims, repeat finalization, last-unit
allocation, digital/preorder stock, legacy competition/merchandise transitions,
payment attempt reuse, ledger persistence and late provider-response retention.

Limitations: `scripts/fixtures/commerce-schema.sql` is deliberately partial.
Pricing, commission and sweeper definitions captured read-only from production
are executed from `scripts/fixtures/commerce-production-triggers.sql`.
Other notification/XP side effects and full schema are not modeled. PGlite has a single
connection, so sequential last-unit tests do NOT prove separate-session races.
See [PGlite connection limitations](https://pglite.dev/docs/).

## Unresolved Release Gates

1. Run the migrations on a disposable copy of the full current schema, including
   all order/payment triggers and grants. Validate SQLSTATE failures through
   PostgREST, not only direct PostgreSQL roles.
2. Use two real PostgreSQL sessions for same-order finalization, last-unit stock,
   last promo use, first-purchase welcome claim, payment-vs-sweeper and reversed
   multi-variant cart order. Assert one winner, no leaked holds, no double ledger.
3. Inspect active legacy reservations before cutover. The old algorithm could
   reserve digital variants; old holds cannot be inferred from current product
   flags. Drain/reconcile these under the existing system before switching stock
   functions. Never guess a backfill or clamp away a discrepancy.
4. Creating/uncertain provider attempts need an operator reconciliation procedure
   with provider lookup before any retry. No automatic second POST is permitted.
   Zero-total orders, PDP/Buy Now, admin/refund quote parity and outbox remain open.
5. Prove fresh sandbox payment/webhook/receipt and sweeper survival on the exact
   deployed SHA. TestSprite must target that revision, not unchanged production.

## Ordered Action After Approval

Do NOT apply now. After the gates above and a separate owner approval, pause new
Store checkout, reconcile/drain legacy holds, capture schema/trigger definitions,
then apply these complete transaction files in this order:

1. `supabase/migrations/20260906110000_commerce_quote_snapshot.sql`
2. `supabase/migrations/20260906111000_store_payment_attempts.sql`
3. `supabase/migrations/20260906112000_commerce_inventory_scope.sql`
4. `supabase/migrations/20260907040000_products_public_read_anon.sql` (BLOCKED on column protection)

All four must be reviewed and finish before running new checkout code. Migration 1's finalizer
depends at runtime on migration 3's private stock helper. Do not call it midway.
On failure, keep checkout paused and repair/roll forward from the verified state.
Do not drop quotes, payment attempts, welcome claims, or newly nullable guest
payments after traffic starts. Code rollback must preserve these histories and
must not re-enable the old repricing/stock implementation for quoted orders.

No production SQL, merge, Lovable publication, real charge, or key change occurred.

## Skills And Checkout

| Skill | Invoked how | What it changed |
| --- | --- | --- |
| fable-5.1-intelligence-superpowers | Loaded installed SKILL.md during this continuation | Required reproduction rather than accepting the handoff |
| engineering-payments-billing-engineer | Loaded installed SKILL.md | Kept money/ownership/maintenance decisions with root |
| spec-implement / spec-converge | Loaded installed SKILL.md files | Updated executable evidence without closing incomplete runtime tasks |

DID: cron compatibility repair and stronger SQL evidence.
EVIDENCE: 70 unit tests, 28 SQL cases and ordered replay.
FAILED: public internal-metadata release assertion.
BLOCKED: production application/publication remains owner-gated.
NOT DONE: column boundary, multi-session/full-schema proof, deployed sandbox/UI/TestSprite acceptance.
NEXT: root implements the public/private catalogue contract in the resume guide.
Self-score: 6/10 for this local checkpoint, not release readiness.
