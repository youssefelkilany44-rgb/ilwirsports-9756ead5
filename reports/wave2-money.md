# Wave 2 Money Regression Evidence

## Scope

Store/nonmembership HitPay webhook tests only. No runtime handler, migration, live provider call, or send was changed. Root's current handler patch remains uncommitted in the root worktree and is expected to make the new RED cases pass.

## Required behavior

- Payment lookup error or missing `payments` row returns HTTP 500 before `orders.status` can become `paid`, records a `webhook_events` failure prefix, and releases the dedupe claim.
- Payment update must target `priorPayment.id`, use `.select("id").maybeSingle()`, and treat an error or zero-row result as HTTP 500 with no order mutation and dedupe release.
- Amount mismatch and closed-order reconciliation may return HTTP 200 only after a durable `webhook_events` insert succeeds. A rejected insert returns HTTP 500 and releases dedupe.
- `webhook_events.order_id` and `payment_id` receive UUID-shaped values; raw payload remains available for provider references that are not UUIDs.
- Both legacy body HMAC and raw JSON header HMAC are covered, including a repeated signed header callback that dedupes without another financial write.

## Focused test evidence

Command:

`vitest run --project unit src/test/wave1-money-webhook-handler.test.ts src/test/provider-amount-check.test.ts src/test/hitpay-fulfilment-never-silent.test.ts src/test/webhook-late-payment-closed-order.test.ts`

Observed on this isolated branch before importing root's uncommitted runtime patch: 4 files, 49 passed, 10 failed. The failures are expected RED evidence for the new payment lookup/update guards, required reconciliation logging, and the static checks aligned to root's new handler/health source shape. No full suite was run.

## Not proven

- Root's uncommitted handler and Store Health changes are not merged or independently green in this worktree.
- No live or sandbox HitPay delivery, Supabase production read/write, inventory decrement, or provider settlement was exercised.
- Membership webhook amount/RPC-error behavior remains outside this Store test scope.
