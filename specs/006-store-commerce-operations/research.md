# Research — 006 Phase 0 (2026-09-04)

Resolves every NEEDS CLARIFICATION raised by the §9 clarifications. Nothing below is assumed;
each row names where it came from.

---

## R1 — Can refund execution be proven without live keys?

**Decision: yes. Build and prove the entire refund path in the HitPay sandbox.**

**Rationale.** HitPay publishes a Refund API supporting **full and partial** refunds without
dashboard intervention, and its sandbox "closely mirror[s] the live API in terms of request
structure, response format, and webhook payloads." HitPay's own testing guidance names
**full and partial refunds** among the minimum cases to exercise in sandbox. So the owner's choice
of real refund execution carries **no live-key requirement to reach done** — FR-049 is satisfiable.

**Alternatives considered.** Manual-only (rejected by the owner). A stubbed refund client
(rejected — it would prove our code and nothing about the rail, the same regression class as
replacing a real Postgres with a JS `Map`).

**Consequence.** Sandbox credentials are a *prerequisite* task, not a blocker: sandbox accounts
self-register at `dashboard.sandbox.hit-pay.com`, key under Settings → Payment Gateway → API Keys.
The key is a secret and lives only in `.secrets_vault` / runtime env — never in Git, SQL, logs or a
prompt.

---

## R2 — What shape must the refund operation take, given "future payment terminals too"?

**Decision: a rail-agnostic `refundOrder(orderId, idempotencyKey)` server function that dispatches
to a rail adapter. HitPay online is the first adapter; manual DuitNow is a peer adapter, not a
fallback; HitPay In-Person is the third.**

**Rationale.** The owner named future terminals in the same breath as the refund choice, which
makes rail-count a design input rather than a later migration. HitPay itself ships **In Person
Payments**, so the likely terminal is the same vendor behind a different endpoint — exactly the
case a thin adapter absorbs and a direct call does not. ILWIR already has two live rails (HitPay
and manual DuitNow), so single-rail code would be wrong on the day it was written.

**Alternatives considered.** Calling HitPay directly from `updatePaymentStatus` (rejected — bakes
one rail into the order state machine and makes the manual path a special case). A generic
payments abstraction layer (rejected as YAGNI — one operation, three adapters, no more).

---

## R3 — What does the industry require of a programmatic refund?

**Decision: adopt four practices, all of which become functional requirements.**

| Practice | Source | FR |
|---|---|---|
| Idempotency key **mandatory** on refund creation — Shopify made it so in Admin API 2026-07 | Shopify `refundCreate` | FR-046 |
| Persist the provider's own ids (`refund.id`, `payment_intent`, `charge`) for reconciliation | Stripe refund guidance | FR-047 |
| Pull provider refund state on a schedule; catch drift, especially partials and disputes | Stripe refund guidance | FR-048 |
| Verify a refund with a controlled order across **inventory, notification, transaction status and accounting** — four checks, not one | Shopify refund testing guidance | SC-014 |

That last row is the one that matters most here, because it is the same rule the project
constitution already states independently: Principle IV forbids collapsing independent claims into
one. A refund that restocked but did not notify is not a refund that worked.

**Alternatives considered.** Trusting our own `status` column as the record of truth (rejected —
FR-047 makes a refund without a provider reference `UNVERIFIED`, never `refunded`).

---

## R4 — Should the welcome discount and the membership discount compete, stack, or sequence?

**Decision: sequence. Cart applies the larger; membership is sold on the success screen.**

**Rationale.** The two offers win at different moments and the data separates them cleanly.
One-time discounts convert better **at first purchase**; memberships win on **lifetime value** —
brands running a membership alongside transactional commerce report members at **20–30% of
customers producing 60–70% of revenue**, with paying members retained **two to five times longer**
than free-tier users. The mechanism is the **endowment effect**: having paid for access, people
value and use the benefit more. Tiered structures outperform flat discounts by adding progression
and exclusivity rather than a bigger number.

Meanwhile the documented cart-abandonment failure is exactly ILWIR's current screen: a shopper
holding one offer meets a second whose interaction rule is invisible to them. Putting the upgrade
CTA in the cart makes the checkout compete with a subscription pitch at the moment of highest
drop-off — and loses both.

**Alternatives considered.** Stacking (rejected — compounds margin loss on the first order and
makes the membership perk invisible afterwards). Gating welcome to non-members (rejected — a
member's first order would price worse than a stranger's, which reads as a penalty for joining).

**Consequence.** The upsell must be computed from the order that just completed, using the single
pricing helper (Constitution Principle II), and must never claim a saving the customer could not
have obtained (FR-053).

---

## R5 — Why do the 25 `admin.store.*` routes need their own sweep?

**Decision: run the 009 W0 classification over them, unchanged.**

**Rationale.** Spec 009 classified 91 admin routes and **explicitly excluded** the 25
`admin.store.*` routes to avoid overlapping 006. The consequence, unintended, is that they are the
only admin surface in the product that has never been classified at all. The 009 model already
proved itself there — 91/91 classified, A=62 B=27 C=1 D=1 — and its central insight applies
directly: a dead tab has four different causes requiring opposite remedies, and guessing which one
is why "fixing" admin tabs has historically not stuck.

**Alternatives considered.** A fresh bespoke audit (rejected — throws away a validated instrument
and produces rows that cannot be compared with the other 91).

---

## Sources

- [Shopify `refundCreate` — Admin GraphQL](https://shopify.dev/docs/api/admin-graphql/latest/mutations/refundCreate)
- [Streamlining customer refunds with Stripe APIs](https://www.aicoursify.com/blog/streamlining-customer-refunds-with-stripe-apis)
- [HitPay Sandbox — complete testing guide](https://hitpayapp.com/blog/hitpay-sandbox)
- [HitPay online payments API guide](https://docs.hitpayapp.com/apis/guide/online-payments)
- [HitPay In-Person Payments](https://docs.hitpayapp.com/apis/guide/in-person-payments)
- [Subscription vs one-time models: which converts better for ecommerce](https://www.referralcandy.com/blog/subscription-vs-one-time-ecommerce)
- [Subscription loyalty programs: paid memberships and retention](https://enable3.io/blog/subscription-loyalty-programs-how-paid-memberships-drive-retention)
- [Tiered loyalty program statistics 2026](https://www.rivo.io/blog/tiered-loyalty-program-statistics)
- [Promotion stacking — definition, logic, margin control](https://www.voucherify.io/glossary/promotion-stacking)
- [Cart abandonment promotions: what works and what to avoid](https://www.voucherify.io/blog/promotions-teardown-cart-abandonment-promotions)
