# Commerce Kernel Release

Owner request: 2026-09-06. Baseline: `a4ae43b71`. This is a scoped amendment
to Spec 006 and a dependency of Spec 011, not a replacement Store spec.

## Specify And Clarify

- CK-01: One server-calculated integer-cent quote supplies every money surface.
  Persist its complete immutable snapshot before requesting payment. Never
  reconstruct a HitPay amount from browser state or reprice a paid order.
- CK-02: PRODUCT discounts precede ORDER discounts, then SHIPPING. A volume
  rule must target an explicit product. A null-product legacy rule cannot
  silently apply to digital merchandise. Explicitly targeted digital rules
  remain possible. Best incompatible order benefit wins: member, welcome,
  percent reward, or fixed reward. Never add welcome to the member percentage.
  Bundle and volume campaigns are incompatible: choose the higher complete
  product saving, not both. Membership/threshold/free-shipping benefits form
  the separate SHIPPING class and never add multiple shipping waivers.
- CK-03: Physical shipping qualification uses physical merchandise only.
  Preserve the existing pre-discount threshold basis, excluding digital value.
  Digital-only orders have no shipping, stock hold, or shipment. Preorder is
  explicit and remains separate from physical stock availability.
- CK-04: Spec 006 FR-050 still supplies first-purchase eligibility. The owner's
  RM212.63 basket assumes a returning Pro customer (no welcome benefit).
  An eligible first purchase uses the better welcome benefit, not both.
- CK-05: Unknown tier, unreadable eligibility, missing rate, mixed currencies,
  invalid quantities or non-integer monetary inputs refuse a payable quote.
  Tax must be a configured value, not inferred from language or geography.
  Preserve the current no-separate-tax behavior (zero tax cents); a tax-policy
  change must be explicitly configured and versioned before launch.
- CK-06: Hash/version bind quote contents; hashes are not authorization.
  Only trusted server code may persist prices. Validate customer ownership,
  current cart contents and quote revision before taking money.
- CK-07: A payment request retry must not charge twice. A validated webhook,
  not a redirect or manual SQL status change, confirms payment. Notification
  failures must not undo a committed domain operation.
- CK-08: Keep commercial Barakah retired; preserve spiritual surfaces. Never
  publish imports or send marketing without the required owner/consent gates.

## Plan

1. Reconcile source, deployment and live schema independently. Review the old
   trigger, both checkout functions, membership resolver and stock RPC.
2. Implement and test quote calculation with explicit inputs, per-line product
   discounts, best order benefit, physical-only shipping and stable snapshots.
3. Resolve inputs on the server from authorized catalogue, membership, promo
   and shipping reads. Reuse existing reward validation; never accept a price
   or membership tier sent by a customer.
4. Add a reviewed migration for snapshot persistence, immutable totals and
   concurrency-safe finalization. Preserve legacy orders. Apply only after
   explicit owner approval, with preflight and rollback instructions.
5. Wire cart, PDP/Buy Now, member and guest checkout to quote responses. Changed
   price/stock/eligibility requires a visible re-quote, not silent charging.
6. Route HitPay, ledger, receipts/admin/refunds through the stored snapshot.
   Reuse existing domain handlers; do not conflate subscriptions with orders.
7. Verify stock, membership and registration state transitions, then admin
   import/outbox and mobile UI. No unrelated spec backlog in this release.
8. Targeted tests, typecheck/build, deployed browser and sandbox transactions,
   then full unit gate and renewed convergence. No paid marking by SQL.

## Dependencies And Ownership

Coordinator owns quote contracts, migrations and shared pricing/server files.
Customer lane can integrate only after that contract is frozen. Admin/payment
lane can operate only on the same persisted contract. Separate worktrees and
named paths; do not revert other agents' work or push directly to main.

## Evidence And Rollback

Tests import actual production functions/components. Mocks may inject I/O but
must not invent a separate journey. SQL assertions must run against the real
schema. Each deployed proof records SHA, role, amount, order/reference IDs,
before/after state and a negative control, without PII or secrets.

New and legacy order paths require explicit compatibility tests. Do not deploy
code referencing unapplied columns. Rollback stops new checkouts first, never
rewrites historic paid totals, and preserves payment/notification history.

## Initial Analysis

Confirmed at baseline: client calculations disagree; guest return value is
computed before discounts; live orders have no quote columns; global volume
rule includes all products; stock RPC does not skip Power-Ups. Live payments
still number 14, newest 2026-08-27. These are independent from preview binding
recovery and publishing. Spec 011 lacked a plan at the start of this pass.

The generic Spec Kit scripts are absent from the repo's partial `.specify`
scaffolding. Skill documents were loaded; manual artifact work is not reported
as a successful invocation of missing scripts. The external Planner returned
unavailable; no delegated implementation was dispatched under an invented plan.
