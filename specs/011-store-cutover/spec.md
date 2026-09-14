# Spec 011 — Store: Production Cutover and Merchandising Proof

**Created:** 2026-09-05 · **Owner:** Youssef · **Status:** specify complete, clarify/plan queued
**Branch discipline:** migration timestamp band `...11xxxx` for this spec only.

---

## 1. Why this spec exists, and what it is not

The owner's ask was *"make sure all the store is 100% working like a professional store"* and
*"when we go to production, we don't face any issues and the customers come tell me there is an
error."* That is not a request to build a store. **The store is largely built**, and the fastest
way to waste this spec is to rebuild what already ships.

### 1.1 Implementation scan — what is already on disk

Counted in the working tree at `19b61c2f0`, not inferred from a ledger:

| Surface | Route / module | State |
|---|---|---|
| Promo codes | `admin.store.offers/promo-codes-section.tsx` | built |
| Gift with purchase | `admin.store.offers/gwp-section.tsx` | built |
| Tiered offers | `admin.store.offers/tiers-section.tsx` | built |
| Promo banners | `admin.store.offers/banner-section.tsx` | built |
| Offer performance | `admin.store.offers/performance-card.tsx`, `evaluations-table.tsx` | built |
| Discount codes table | `public.discount_codes` | in migrations |
| Cart abandonment | `src/routes/api/public/hooks/cart-abandonment.ts` | built |
| Collections, homepage, boosts, wishlist | `admin.store.collections/homepage/boosts/wishlist.tsx` | built |
| Product editor | `admin.store.products.tsx` (439 lines) + `admin.store.products/` | built |
| Preview surfaces | `admin.store.preview.{index,product,cart,checkout,order}.tsx` | built |
| SEO/JSON-LD/feeds | `admin.store.{jsonld-check,pdp-check,feed-diff}.tsx` | built |
| Audit trail | `admin.store.{audit,audit-trail,audit-events}.tsx` | built |
| Webhook handler | `api.public.webhooks.hitpay.ts` (HMAC + timingSafeEqual + idempotency) | built |
| Email domains / health | `admin.email-domains.tsx`, `admin.email-health.tsx` | built |

**So the gap is not construction. It is proof.** Not one of those controls has a record of a
human or a test operating it end to end and observing the intended effect. A green unit suite
does not prove a promo code reduces a total, and 27 admin store routes existing does not prove
27 of them do anything.

### 1.2 Out of scope

- Rebuilding the importer, the SEO engine, or the feed generator. All three ship.
- Anything that requires live HitPay credentials. **HitPay stays in sandbox** for the whole of
  this spec; the live cutover is section 6 and is the owner's action alone.
- Marketing content, product photography, and catalogue decisions. Those are not engineering.

---

## 2. The standard being measured against

"Like Shopify" is not a feeling. For this spec it decomposes into five properties a customer or
an operator can check:

1. **One number, everywhere.** The price a customer sees on the product page is the price in the
   cart, in the total, at the payment page, on the success screen, in the receipt email, and in
   order history. A one-cent disagreement is a defect.
2. **Every control does what its label says.** No button that does nothing. No tab that renders
   an empty box because a read failed.
3. **Five states per surface.** Loading, empty, restricted, failed, success. A surface with only
   a success state lies the moment anything goes wrong.
4. **A failed read is never rendered as a fact.** No `?? 0` on money, no `?? "free"` on a
   membership, no "coming soon" for a missing table. This is the house bug class and it has
   recurred four times.
5. **The operator can undo.** Every destructive action confirms with the specific thing named,
   and every state change lands in the audit trail.

---

## 3. User stories

- **US-1 (P1) — A customer buys something and the money is right.** Nine surfaces, one number.
- **US-2 (P1) — A customer pays and the order becomes paid.** The webhook actually fires, is
  verified, and moves the order. Today no order has ever reached `paid`.
- **US-3 (P1) — An operator adds a product and it is buyable.** Create, image, variant, price,
  stock, publish, appear, add to cart, check out.
- **US-4 (P2) — An operator runs a promotion and it applies.** Code, GWP, tier, banner — each
  created in admin, each observed changing a customer's total.
- **US-5 (P2) — A customer who abandons a cart is emailed, once.** And can unsubscribe.
- **US-6 (P2) — An operator sees the truth in analytics.** Zero orders must read as "no orders
  yet", not as a broken chart.
- **US-7 (P1) — The owner can move to live payments in a known order and roll back.**

---

## 4. Functional requirements

**Money integrity**
- FR-001 A receipt is never sent with an unproven total. A missing total refuses the send and writes an audit row.
- FR-002 One money formatter across app and email. Byte-identical output for the same order.
- FR-003 Every one of the nine money surfaces renders from the same server-side figure.
- FR-004 Discounts, shipping and tax each appear as their own line before the total.

**Payment rail**
- FR-005 The webhook shape is proven by one real sandbox delivery, not by reading code.
- FR-006 `HITPAY_SALT` presence and match are verified at boot; absent means fail closed.
- FR-007 An unverified delivery writes an audit row and returns a non-2xx that HitPay will retry.
- FR-008 An unknown topic returns 2xx and is ignored.
- FR-009 Replaying a delivered webhook twice moves the order once.
- FR-010 `HITPAY_MODE` and the credentials are checked together; mode alone must not be flippable into a broken state.

**Merchandising**
- FR-011 Each promo type is created in admin and observed changing a customer total.
- FR-012 An expired, exhausted, or wrong-currency code is refused with a reason the customer can read.
- FR-013 Stacking rules are stated and enforced identically on client and server.
- FR-014 A promotion's performance card reflects real evaluations, not placeholder rows.

**Catalogue**
- FR-015 A product created through the admin UI is buyable within one session, with no SQL.
- FR-016 Image upload states progress, failure and retry.
- FR-017 A product without a price, image or stock cannot be published, and says which is missing.
- FR-018 Deleting or archiving a product names the product in the confirmation.

**Lifecycle email**
- FR-019 Cart abandonment sends at most once per cart, and never after purchase.
- FR-020 Every marketing email carries an unsubscribe that works on first click.
- FR-021 Transactional and marketing sends are separable; unsubscribing from one never suppresses the other.

**Operator surfaces**
- FR-022 All 27 admin store routes render all five states.
- FR-023 Analytics with zero data reads as an empty state, never as an error or a zeroed chart.
- FR-024 Every state change appears in the audit trail with actor and timestamp.

**Cutover**
- FR-025 A written, ordered cutover runbook exists with a rollback step at each stage.
- FR-026 Sandbox and live are distinguishable in the UI and in `orders.payment_mode`.
- FR-027 The first live transaction is a real, small, refunded purchase by the owner.

---

## 5. Success criteria

- SC-001 A seeded order shows the identical total on all nine surfaces.
- SC-002 A sandbox payment moves an order to `paid` without manual intervention.
- SC-003 A product goes from "does not exist" to "bought" in under ten minutes, UI only.
- SC-004 Each of the four promo types is observed changing a total.
- SC-005 All 27 admin store routes have a recorded observation of all five states.
- SC-006 Zero surfaces render a fabricated value from a failed read.
- SC-007 The cutover runbook is executed on sandbox first, end to end, before any live key exists.

---

## 6. The cutover, and why it is last

The owner asked how to test before production. The answer is that **sandbox is the test
environment, and it has not been walked yet.** Nothing here needs live keys. The order is:

1. Prove the webhook shape and the salt in sandbox (US-2).
2. Walk the whole money path in sandbox (US-1).
3. Walk product creation and every promo type in sandbox (US-3, US-4).
4. Walk all 27 admin surfaces for five states each (US-6).
5. Only then: owner sets live credentials **and** mode together, in that order, and buys one
   real item at the smallest possible price, then refunds it.

Steps 1 through 4 are agent work. Step 5 is owner-gated.

## 7. Final money release amendment — 2026-09-14

The current owner execution request authorizes integration, one-at-a-time forward database repairs, and exact-candidate publication. Live cutover and one controlled small purchase are conditional on complete sandbox proof; absent payment credentials or an approved payment method block that step, not independent engineering work.

### Clarifications
- Preserve freshly fetched main and integrate release-commerce, frontend-live, sports-domain in that order. Never replace main with an older branch.
- Live catalogue evidence supersedes old migration lists. Already-repaired views are verified, not blindly recreated. No team-identity migration or bulk database push.
- Product type takes precedence when it identifies a supported Store category; a generic merchant taxonomy must not erase a specific legacy category. Empty strings are unknown.
- Unknown availability is not zero; `{stock:3, available:null}` yields three units. Reservations and final purchasability remain server-authoritative.
- No sandbox success, entitlement proof, deployment or real payment may be inferred from unit tests. A controlled live purchase needs a disclosed actual product/amount and authorized payment method.

### Additional requirements and acceptance
- FR-028 Preserve all four histories and merge the host sheet's explicit reason/audit UX with QR provenance; no host-only verification claim.
- FR-029 Preserve public-view security_barrier and private product grants, real identifiers and inventory, and distinguish catalogue failure from empty results.
- FR-030 Normalize supported category aliases and composed mapper availability with regression tests; keep quick-add failures visible, wishlist reachable and scarcity factual.
- FR-031 Prove Free/ILWIR+/Pro/Elite canonical prices and every built server gate; hide or label unbuilt perks. Prove membership billing/webhook, periods, replay, cancellation, expiry and tier changes. No recurring claim without an executed provider plan.
- FR-032 Fix T208 isolation without suppressing the real forbidden-location check. Require diff, TypeScript, focused/full unit, build and browser gates on the candidate.
- SC-008 An actual catalogue Store sandbox sale and refund show quote/payment/order/receipt equality, exactly-once inventory/restock and refund cap before live.
- SC-009 A membership sandbox sale activates only via verified webhook, persists on reload, and duplicate delivery does not extend the period.
- SC-010 Exact candidate equals published version marker before controlled live verification; failure means no live release.
