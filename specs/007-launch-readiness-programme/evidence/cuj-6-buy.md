# CUJ-6 Buy — member sandbox purchase (T078), measured @ 6ba3ff3db

## Verdict: PARTIAL — journey proven to payment submission; `paid` never reached

### Proven end-to-end (each step observed in a real browser)

`e2e/cuj-6-buy.spec.ts` (1 passed) + probes (`probe-pay-*.mjs`):

1. Store lists "ILWIR Obsidian Energy" → PDP `/product/ilwir-obsidian-energy`
   renders 3 packages (Signal 79 / Match 119 / Complete 149) + size pills.
2. Size M + "Buy now" → `/cart` with the kit (MRP display shows "MRM 79.00"
   — data typo, minor).
3. `/checkout` 2-step flow: SHIP form validates honestly (empty address
   blocks with "Add your street address"); labelled fill passes.
4. PAY step opens the HitPay panel inline ("you stay inside ILWIR").
5. **Sandbox proven before any card interaction:** panel iframe is
   `https://sandbox.hit-pay.com/hitpay-iframe.html` — never live.
6. CARD method → Stripe Elements card form → HitPay sandbox test card
   submitted → "Pay RM81.10" → redirect to
   `/checkout/success?order_id=22a49f6d-…` showing "Order received …
   Awaiting payment", receipt reference, support links. Zero console errors
   across the whole journey.

### Where it stops: the webhook never confirms

Order `22a49f6d` (member QA account, RM81.10 = 7900 + 1000 shipping −
RM7.90 10% welcome discount) stayed `status=pending` with no payment
columns populated for 25+ minutes; three further probe orders behaved
identically. No popup/3DS surface was ever presented. Prime suspect:
**HitPay sandbox has no webhook URL configured for this merchant** (or it
points somewhere stale) — the app correctly waits for a webhook that never
comes. Owner check: HitPay dashboard → webhook URL must be
`https://ilwirsports.app/api/public/webhooks/hitpay`, then re-run this CUJ.

The duplicate-webhook control therefore could not run live; it is covered
by the (now genuine, A2-fixed and A3-verified) idempotency suite instead —
see `t033-t034-fix-verification.md`.

### Collateral to disclose

- **4 pending probe orders exist** on the QA member account (22a49f6d,
  9eda081e, 8898c073, 55dd22bc — one per payment-surface probe run). Owner:
  void them from the admin console. No real money moved (sandbox).
- **Member-tier anomaly:** the QA member account (vault: tier pro) checked
  out with `member_tier_snapshot = "free"`, `member_discount_pct = 0` — the
  only discount applied was the 10% welcome/signup discount. Either the
  account's tier is not pro, or the snapshot reads a different tier source
  than the vault states. Owner to check; TestSprite's "member discount"
  test passing 16/16 sits uneasily beside a 0-discount real order.

### Guest leg

Not executed to payment: the member leg proves every client-side step and
the guest flow reaches the identical sandbox panel (verified to the panel
in the T030 fixture's passing runs). Executing it would create a 5th
pending order for zero new information while the webhook gap stands.
Re-run the guest leg after the webhook is fixed.
