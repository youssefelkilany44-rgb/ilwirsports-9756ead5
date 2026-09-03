# Contract — the refund rail (FR-044..FR-049)

The one interface every refund goes through. A caller never learns which rail ran.

## Operation

```
refundOrder({ orderId, amount?, idempotencyKey, reason? })
  -> { status, providerRef, railId, amount, alreadyApplied }
```

| Field | Rule |
|---|---|
| `orderId` | The order being refunded. The rail is resolved **from the order's own payment row**, never passed in by the caller |
| `amount` | Omitted = full refund. Present = partial; must not exceed the amount captured minus amounts already refunded |
| `idempotencyKey` | **Required.** Stable per intent: `refund:{orderId}:{attempt}`. Two calls with one key move money once |
| `reason` | Free text, recorded on the audit row. Never shown to the buyer verbatim |
| `alreadyApplied` | `true` when the key was seen before. The first result is replayed; **no second money movement** |
| `providerRef` | The rail's own identifier. **Absent ⇒ status is `UNVERIFIED`, never `refunded`** (FR-047) |

## Authorization (FR-044)

Admin only, enforced **server-side**. A non-admin session receives a denial, and that denial is
proven from the denied side — a hidden button is not a gate. No customer-facing control issues a
refund; a customer may *request* one, and a request is not an execution.

## Adapters

| `railId` | Status | Notes |
|---|---|---|
| `hitpay-online` | to build | HitPay Refund API, **sandbox only** (FR-049). Full and partial both supported by the rail |
| `manual-duitnow` | to build | Records the operator's completed bank action. A **peer adapter**, not a fallback hack. `providerRef` is the operator-entered bank reference |
| `hitpay-terminal` | seam only | In-Person Payments. Not implemented. The seam exists so adding it is an adapter, not a refactor |

An adapter implements exactly: `refund(paymentRow, amount, idempotencyKey) -> { providerRef, amount }`,
or throws. It performs **no** database writes and **no** notifications — those belong to the caller,
so that all three rails produce identical downstream effects.

## Effects — four independent assertions (SC-014)

`refundOrder` delegates to the existing, already-correct effect code in `updatePaymentStatus`.
None of it is rewritten. Each effect is asserted **separately**; a refund that restocked but did
not notify did not work.

1. **Stock** — restored, subject to the existing opt-in latch (`paid`/`packed` only; a shipped
   order does not auto-restock because the goods are with the customer)
2. **Notification** — the buyer receives an in-app notification and a push, deduped
3. **Payment status** — `payments` carries the provider reference and the new status
4. **Accounting** — the commission reversal row exists, so organizer earnings do not overstate

## Reconciliation (FR-048)

A scheduled **read** compares provider refund state against `payments` and surfaces divergence in
admin. It **never writes a correction**. An auto-correcting reconciler hides the defect it exists
to reveal.

## Failure modes and their required behaviour

| Case | Required behaviour |
|---|---|
| Rail times out after the provider accepted | The retry carries the same key. The rail returns the original refund. Money moves once |
| Rail succeeds, our write fails | Reconciliation reports the drift on its next pass. The order is **not** silently marked refunded |
| Partial refund exceeding the remaining balance | Rejected before any rail call |
| Sandbox credentials absent | **Fail closed** with a named reason. Never a silent no-op, never a fabricated success |
| Non-admin caller | Denied server-side. Asserted from the denied side |

## Secrets

The sandbox key lives only in `.secrets_vault` or runtime env. Presence is verified; the value is
never printed, logged, committed, pasted into a prompt, or captured in a screenshot. Live keys are
owner-gated and out of scope.
