Task: T-014-072 GA4 funnel (SC-221) / T-014-073 refund references the original transaction (FR-243)
Evidence: SOURCE+TESTED_LOCAL with a REAL mutation negative control. PROVIDER_VERIFIED half NOT obtained.
Date: 2026-09-21
Repo SHA: 9cd8d04e7
Deployed SHA: fe319cb6d2fb1fecb79c0934e267e4bca3785fb9  (GIT != LIVE)

SKILLS: engineering-payments-billing-engineer, webapp-testing

## Status: still BLOCKED, but the executable half is now proven

Both tasks require **PROVIDER_VERIFIED** — all eleven events observed in GA4
against a deployed build. That needs publish (OG-204); the refund half also
needs HitPay sandbox credentials (OG-202). **Neither provider proof was
obtained and neither task is marked done.**

What was executable without a provider is the part each task's **negative
control** names, and that part is now run for real rather than asserted from
source.

## T-014-072 — "Change a price client-side and confirm the event still reports the server value"

`src/test/t072-ga4-money-authority.test.tsx` renders the real
`checkout.success.tsx` with the real `trackPurchase` call site, tampers with
everything a browser can reach (`window.__clientPrice`, `sessionStorage.cart`,
`localStorage.cart` pointing at 0.01 × 999), and asserts the emitted GA4
payload:

```
value      = 159        (the server's total_cents 15900 / 100)
currency   = "MYR"
items[0]   = { price: 159, quantity: 1 }
tx         = "order-server-1"
```

None of the tampered values appear. Money comes from the receipt the server
returned, not from anything the client holds.

**This negative control was proven able to fail.** Mutating the real money
source in `src/routes/checkout.success.tsx`:

```
- value: Number(purchaseOrder.total_cents ?? 0) / 100,
+ value: Number((globalThis as any).__clientPrice ?? purchaseOrder.total_cents ?? 0) / 100,
```

→ **2 failed / 6 passed.** Restored immediately; `git diff --stat` on the file
was empty afterwards and the suite returned to 8/8. A control that cannot fail
is not a control.

### Positive control for the same assertion

The second test changes the **server's** `total_cents` to 4250 and the event
moves to `42.5`. Without it, the first assertion could pass on a hardcoded 159.

### The eleven events

All eleven map to their real GA4 names, asserted from the module itself:
`view_item_list`, `select_item`, `view_item`, `add_to_cart`,
`remove_from_cart`, `view_cart`, `begin_checkout`, `add_shipping_info`,
`add_payment_info`, `purchase`, `refund`. Meta receives only the four events
with a matching pixel.

## T-014-073 — "Fire a refund with a wrong id and confirm it does not net out"

- A refund carrying `order-NOT-the-one` is emitted with that id verbatim, and
  the assertion pins that it is **not** the purchase's `order-server-1` — the
  netting-out is GA4's job and depends entirely on this field matching.
- A refund with **no** id is refused outright: nothing reaches `gtag` or `fbq`.
- The admin refund call site passes the **order's own** id
  (`transaction_id: String(o?.id ?? id)`), never a refund identifier.
- `trackRefund` appears in the admin route and nowhere in the browser cart or
  checkout — the refund event is fired from the post-refund admin view.

## Honest limits

- Evidence class is **SOURCE+TESTED_LOCAL**. Nothing here observes GA4. A
  recorded provider walk still requires OG-204 (and OG-202 for the refund
  half). These tasks stay BLOCKED.
- The eleven events were asserted from the module's dispatch table and driven
  through the real call sites, not observed arriving at GA4. Network delivery
  is unproven.
- The t072 tests drive `checkout.success.tsx` with a mocked query layer, so
  they prove the *call site's* data flow, not the server function behind it.
  The server function's own behaviour is covered by
  `commerce-events-dedupe-consent.test.ts` and the T-014-070 claim work.
