# Store money, membership and inventory truth — Spec 013 dependency audit

Date: 2026-09-16
Mode: read-only. Values are evidence, not repair authorization.

## Payment ledger

`PROVEN_LIVE`: the ten newest `payments` rows are HitPay rows; one is `succeeded`, the remainder
are `pending`. The succeeded row is bound to the known sandbox-paid order. This is live ledger
evidence, not a new provider transaction.

`PROVEN_SOURCE`: `commerce-payment.server.ts` requires a current hashed quote, payable pending
order, unexpired reservation, unchanged amount/currency and matching payment mode before starting.
It claims `begin_store_payment_attempt` before calling HitPay and refuses to auto-retry an uncertain
provider response.

## Payment-attempt observability gap

`PROVEN_SOURCE`: `20260906111000_store_payment_attempts.sql` constrains attempt state to only
`creating|ready`. `complete_store_payment_attempt` persists the `payments` row and moves the
attempt to `ready`. The webhook updates `payments.status` and `orders.status`, but the inspected
paid path has no terminal attempt state.

`PROVEN_LIVE`: the current attempts observed earlier remain `ready`, including the order whose
payment ledger is `succeeded` and order is paid. This is consistent with the source schema; it is
not evidence of failed settlement. It **is** an operator-observability hole: attempt state cannot
distinguish a checkout URL that is merely ready from a successfully settled attempt.

Do not "fix" this by treating the return URL as payment truth. Any future terminal attempt state
must be written only from the durable verified webhook transition and must preserve replay/CAS
semantics. This finding belongs to the 012 money convergence lane; 013 must not rewrite it.

## Refund ledger

`PROVEN_SOURCE`: the repo owns `public.refund_requests`, with unique `idempotency_key`, order/rail/
amount binding, provider reference/response and admin-only RLS policy in the authoring migration.
A query for the wrong candidate names (`refund_idempotency`, `refund_idempotency_ledger`) returned
schema-cache absence; that is not table absence. The canonical relation is `refund_requests`.

**Live rows/policies are not yet proven.** Query the canonical table next; do not upgrade the
migration file to production proof.

## Inventory

`PROVEN_SOURCE`: stock reservation groups quote lines where `inventory_policy='stock'`, updates
`reserved` only when `stock-reserved >= quantity`, orders variant ids to reduce lock-order risk,
consumes reserved stock only on the paid transition and releases reservations on terminal unpaid
states. Restock is a separate exactly-once lane.

`PROVEN_LIVE`: exercised QA orders seen in this pass were preorder lines. Therefore concurrent
finite-stock behaviour remains `UNKNOWN`; preorder success does not prove oversell safety in the
live schema.

## Membership overlap — corrected classification

`PROVEN_LIVE`: two users have overlapping active membership rows (elite+pro and pro+plus).
`PROVEN_SOURCE`: `get_active_membership_tier` resolves deterministically by tier rank
elite > pro > plus > free, then period end. The effective tier is therefore **not ambiguous** for
callers of the canonical resolver.

Residual risk: lower-tier rows still remain active, and lifecycle/billing/receipt/cancellation code
that addresses a row by user+tier rather than the canonical effective-tier result can perform
multiple active-row side effects. Live billing intents also show repeated completed intents for the
same user/tier and multiple still-pending intents. This needs reconciliation and a uniqueness/
transition policy, but no live rows were modified.

## Boundaries

- HitPay sandbox provider settlement was not re-run.
- Live money remains forbidden.
- No production SQL or customer data mutation occurred.
- No source claim here is `CI_GREEN`; Actions still has no allocated runner.
