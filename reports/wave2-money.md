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

---

## Wave 2 Worker A (money/store) — 2026-09-08, branch `feat/wave2-money`

### Blocker 1 (audit-table incompatibility) — VERIFIED + scoped money-path fix
STATIC: `payment_audit_logs.payment_id` is NOT NULL with FK to
`participant_payments(id)` and `actor_id` is NOT NULL
(`src/integrations/supabase/types.ts:5222-5271`). Every commerce-webhook
`logPaymentAudit` call passes a HitPay `payment_request_id` (not a
`participant_payments` id) or null, with no actor — those inserts fail in
production and are swallowed by the helper's catch. No money response gates on
audit success (all `logAudit` calls are best-effort; `logPaymentAudit` never
throws — pinned by `hitpay-one-provider-boundary.test.ts`), so the fix stays in
the money path: `reportNonFatal` now mirrors each side-effect failure into
`webhook_events` (`step_failed:<step>`, best-effort, queryable in webhook-logs).
Deliberately NOT a reconciliation-card prefix: a failed receipt email on a
fulfilled order is not stranded money. The shared helper is untouched (no
global audit redesign).

### Blocker 2 — fixed with tests
- Mode binding: the webhook never read `orders.payment_mode` (stamped at
  creation by `commerce-order.server.ts`). Added `deliveryModeFromSalt` +
  `webhook_mode_mismatch` → durable reconciliation 200, no mutation. Unknown
  either side (legacy null rows, shared `HITPAY_SALT`) proceeds as today;
  `mode_mismatch:%` added to the health reconciliation card
  (`store-admin.functions.ts`, owned).
- Monotonic ledger: a late `failed`/`pending` topic against a `succeeded`
  payment row no longer un-pays the order (`webhook_stale_event_ignored`,
  durable 200). `failed -> succeeded` recovery still fulfils (pinned).
- Dedupe crash: a `recordHitpayWebhookEvent` throw now writes a durable
  `dedupe_unavailable` 500 row before rethrowing (fail-closed preserved).

### Blocker 3 (membership amount/RPC) — NOT touched (Worker B owns)
Verified money-path fails closed: every store mutation path returns 500 +
releases dedupe on ledger/durable-write failure; reconciliation paths return
200 only after a durable `webhook_events` insert.

### Blocker 4 (catalogue scanner) — NOT touched (Worker E owns)

### Focused test evidence
`vitest run --project unit` on 11 files (wave2-money-monotonic-mode [new, 10],
wave1-money-webhook-handler, provider-amount-check, hitpay-fulfilment-never-silent,
webhook-late-payment-closed-order, hitpay-idempotency,
webhook-background-failures-are-visible, hitpay-one-provider-boundary,
store-money-path-never-silent, hitpay-cutover-salt, payment-mode):
144 passed / 0 failed. `tsc --noEmit`: 5 errors, all pre-existing on canonical
`6bd185098` in untouched files (`app-icon.functions.ts` generated import,
`wave1-adsense-readiness.test.ts`); zero new errors from touched files.

### Not proven
No live/sandbox HitPay delivery, no production read/write, no browser walk.
`step_failed` / `stale_event_ignored` / `dedupe_unavailable` rows are
webhook-logs-queryable, not health-card surfaced (deliberate). Residual risk:
if a dedupe-claim release itself fails, a later retry answers "duplicate
ignored" while the order is still pending — release failure is warn-only by
design; noted, not redesigned here. Cross-worktree note: sibling Wave-2 workers
share one git object store; `git stash` is global across worktrees and a stash
race during this session dropped an uncommitted checkpoint — work was rewritten
from verified content and committed immediately. Prefer per-branch commits over
stash for handoffs.
