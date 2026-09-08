# ILWIR Store — Pricing Constitution

## 2026-09-06 Cutover Amendment

The owner-approved new-order contract is defined in
`specs/006-store-commerce-operations/commerce-kernel-release.md` and implemented
by `src/lib/commerce-quote.ts` with server-resolved inputs. PRODUCT discounts,
then the best incompatible ORDER benefit, then SHIPPING. Welcome and member
percentages never stack. Only physical merchandise qualifies physical shipping.
The returning Pro 3 x RM79 basket totals 21263 cents including Malaysia delivery.

An immutable saved quote supplies checkout, provider amount, ledger and receipt.
UI may format it, not compute another authoritative total. New discounts change
the quote version and regression matrix, not a component's arithmetic.

The articles below document the LEGACY / PREVIEW formula only and are superseded
for snapshotted orders. This amendment is not evidence of deployment. Do not
release until the ordered migration review and sandbox journey proofs are green.

> The one law for every price the user sees. Written because the checkout total
> kept diverging from the cart. This is the contract; the code below enforces it.

## Article 1 — One formula, three surfaces

There is exactly **one** order-total formula. It lives in the database trigger
`orders_recompute_totals()` (migration `20260818160000_amount_freeship_promo.sql`).
It is the **only authority** on what the customer pays.

Every surface that *displays* a total MUST derive it from
`computeStoreOrderTotals()` in `src/lib/store-pricing.ts`, which mirrors the
trigger line-for-line. No surface may compute a discount or total with inline
arithmetic.

| Surface            | File                                   | Must use                         |
|--------------------|----------------------------------------|----------------------------------|
| Cart bag           | `src/components/store/Cart.tsx`        | `computeStoreOrderTotals`        |
| Checkout summary   | `src/components/store/Checkout.tsx`    | `computeStoreOrderTotals`        |
| Server (authority) | `orders_recompute_totals()` trigger    | — (the source of truth)          |

**Invariant:** for identical inputs, Cart total === Checkout total === Server total.
Pinned by `src/test/store-order-totals.test.ts`.

## Article 2 — Order of operations (never reorder)

1. `member_pct` = elite 10, pro 5, else 0.
2. A **fixed-amount** OR **free-shipping** promo code is *mutually exclusive* with
   the member perk → it **zeroes** `member_pct`. Percentages never stack.
3. `fixed_subtotal = max(0, subtotal − bundle − signup − volume)`.
4. `effective_pct = GREATEST(member_pct, reward_pct)`;
   `percent_discount = round(fixed_subtotal × effective_pct / 100)`.
5. `product_total = fixed_subtotal − percent_discount − min(reward_amount, product_total)`.
6. Shipping = base rate, free when `subtotal ≥ free_above`; **elite (10%)** and a
   **free-shipping code** each zero it.
7. `total = product_total + shipping`.

## Article 3 — Rounding is server-exact

The percentage discount is `round(fixed × pct / 100)` — the discount is rounded,
**not** the discounted price. Do **not** use `fixed − round(fixed × (1 − pct/100))`;
it is off-by-one on half-cent edges (RM19.90 Pro → 99¢ vs the server's 100¢).
This was a real cart-vs-server divergence, fixed in commit `15b7f4d`.

## Article 4 — Git ≠ live

A pushed commit does **not** change `ilwirsports.app`. The live site runs the last
**published** build. A pricing fix is only real to a customer after the app is
**republished to prod** (owner action) — and any migration it depends on is applied
by hand (owner action). "Fixed in main" and "fixed for customers" are two states;
always name which one.

## Article 5 — Adding a new discount type

To add a discount (new tier, campaign, bundle rule):
1. Change the **trigger** first (it is the authority).
2. Mirror it in `computeStoreOrderTotals` in the same commit.
3. Add a case to `store-order-totals.test.ts` proving cart == checkout == server.
4. Never add the math to a component. If a surface needs a number, it asks the helper.
