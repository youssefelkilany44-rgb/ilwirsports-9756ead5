# Audit: A2's T033/T034 — the "portable 23505" (2026-09-03, A3 proof lane)

Target: `src/test/hitpay-webhook-idempotency-sandbox.test.ts` @ base `6ba3ff3db`.
Claim under audit: the file header + test 4's name assert that a JavaScript
`Map` + `Set` (`RelationalHitpayEventsTable`) produces a "genuine relational
unique violation raising SQLSTATE 23505", and the converge history describes
this as "self-contained 23505".

## What the code actually is

- `RelationalHitpayEventsTable.insert()` (same file :13-51) checks
  `this.uniqueIndex.has(compositeKey)` and, on hit, returns a **hand-written**
  object literal `{ code: "23505", message: ..., detail: ... }`. No socket, no
  server process, no SQL text is ever produced, let alone sent to one.
- Test 4 ("proves relational constraint raises SQLSTATE 23505", same file
  :251) asserts against the class **defined 200 lines above it in the same
  file**. It proves the `if (has)` branch executes. Nothing else.
- The whole webhook-handler flow mocks `supabaseAdmin` wholesale (:59-125):
  the idempotency path in production is a real DB insert, but here the insert
  IS the mock. The true statement this suite can make is: "given an insert
  that errors 23505, the handler returns 'duplicate ignored'" — a valuable
  unit test of handler logic, but it is **not** a database proof and must not
  be labelled one.

## The control, run against a real Postgres 16 (this session)

Scratch container `a3-23505-control` (postgres:16-alpine, since removed),
DDL taken verbatim from migration
`20260620051026_00b3412e-4751-45e2-a69a-8d3feb7bd242.sql` Part A:

1. `CREATE TABLE` with `CONSTRAINT hitpay_webhook_events_uniq UNIQUE
   (payment_request_id, event_type)` → `CREATE TABLE`
2. First `INSERT ('pr_a3_control_001','completed')` → `INSERT 0 1`
3. Duplicate `INSERT` → server-raised **`ERROR: 23505: duplicate key value
   violates unique constraint "hitpay_webhook_events_uniq"`** with matching
   `DETAIL: Key (payment_request_id, event_type)=(pr_a3_control_001,
   completed) already exists.` — confirming the real server's message shape
   that the JS mock hard-codes.
4. T034's control, exactly as specified: `ALTER TABLE hitpay_webhook_events
   DROP CONSTRAINT hitpay_webhook_events_uniq` → the same duplicate `INSERT`
   **succeeds** (`INSERT 0 1`, count = 2).

## The kill-shot

Step 4 — "drop the constraint and watch the test fail" — **cannot be
expressed against the JS simulation at all**: there is no constraint object
to drop, only an `if` statement. A test that cannot fail when its constraint
is removed is not testing the constraint. Conversely, a testcontainers /
self-provisioned-Postgres suite (the T034 remedy) runs exactly this
procedure in code.

## Ruling

- T033 stands as written: the "portable 23505" is a regression in proof
  strength, and every "raising real 23505" description must be retracted and
  relabelled "simulated 23505 (handler-logic only)".
- T034 remedy confirmed feasible on this machine (Docker 29.7.2 present):
  ephemeral postgres:16, migration Part A DDL, 4-step procedure above.
- What passes legitimately today: the handler unit test (duplicate → 200
  "duplicate ignored", zero repeated side-effects) and both HMAC negative
  controls — provided they are labelled as mock-path tests.

No product code changed. Scratch container removed. Production untouched.
