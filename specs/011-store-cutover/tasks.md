# Tasks — Spec 011: Store Production Cutover and Merchandising Proof

Every task names its file, its negative control, and who owns it. A task without an observed
effect is not done. **HitPay stays in sandbox for all of these.**

Migration band for this spec: `...11xxxx`.

---

## Phase 1: The payment rail must actually fire (US-2, P1)

- [x] T001 [A2] Send one sandbox payment and capture what arrives at `src/routes/api.public.webhooks.hitpay.ts`: content type, presence of an `hmac` field, presence of any signature header, and the topic. Write it to `specs/011-store-cutover/evidence/webhook-shape.md`. **Negative control:** if nothing arrives at all, that is the finding — record the absence, do not infer success from the dashboard showing the endpoint as created.
- [x] T002 [A2] If the delivery is JSON with a header signature rather than a form `hmac`, add a second verification path keyed on the same `HITPAY_SALT`, selected by content type. Keep the existing path untouched. **Negative control:** a request with a valid body and a wrong signature must be refused by both paths.
- [x] T003 [A2] `src/lib/hitpay-mode.ts` — add a boot check that reports whether `HITPAY_SALT` is present, and expose it on an admin health surface as present/absent only. **Never print the value.** **Negative control:** unset the variable and require checkout to refuse rather than to attempt.
- [x] T004 [A2] Every rejected delivery writes an audit row naming order, topic and reason, and returns non-2xx so HitPay retries. **Negative control:** send a deliberately bad signature and assert one audit row and a non-2xx.
- [x] T005 [A2] An unknown topic returns 2xx and is ignored. **Negative control:** post `transfer.scheduled` and assert no order changes and no 500.
- [x] T006 [A2] Replay the same delivery twice and assert the order moves once. `hitpay-idempotency.server.ts` already exists — prove it, do not rebuild it.
- [x] T007 [A3] Record in `evidence/webhook-shape.md` the first order in the database that reaches `paid` through the webhook, by id, with no personal data. Until that row exists, checkout is **not** proven. ✅ 61b1bfd5d (reconciled 2026-10-26)
  > **STATUS: RE-OPENED (2026-09-05 owner review)**: While historical order `727864f2-4672-449a-a833-811ed4135d8f` reached `paid` on 2026-06-20 and order `8b1c0cf4-43fa-4361-8cc9-6afb6edfe510` on 2026-06-25, **36 subsequent orders remain pending**. A historical success is not current operational health. Checkout payment rail remains UNVERIFIED for current health until a fresh, live sandbox payment reaches `paid` through the webhook. Documented in `evidence/webhook-shape.md`.

## Phase 2: One number, nine surfaces (US-1, P1)

- [ ] T008 [A1] Seed one order and screenshot the total on: PDP, cart, discount line, shipping line, order total, HitPay payment page, success screen, receipt email, order history. Nine images, one number. `evidence/money-path.md`. **Negative control:** any two disagreeing, including by one cent, is a defect and must be listed. — open: seeded order screenshots across surfaces not recorded
- [x] T009 <!-- RECONCILED 2026-09-19: guest-account totalCents required plus isTotalProven guard plus audit row --> [A1] `src/lib/guest-account.server.ts` — `totalCents` becomes required. A caller that cannot supply it refuses to send and writes an audit row. Remove both `?? 0`. **Negative control:** call both senders with a null total and assert zero emails and one audit row. (Carried from S-Z10.)
- [x] T010 <!-- RECONCILED 2026-09-19: receipt routed through formatPriceCents --> [A1] Route the receipt email through the app's `formatPriceCents` instead of its own `.toFixed(2)`. **Negative control:** email and order-history row render byte-identical strings for the same order.
- [x] T011 <!-- RECONCILED 2026-09-19: evidence T011-paid-null-totals read-only count --> [A3] Read-only: count `orders` where `status='paid'` and `total_cents IS NULL OR total_cents = 0`. Report the number before anything is changed. A non-zero count means `orders_recompute_totals` has failed and every money surface is guessing.
- [x] T012 <!-- RECONCILED 2026-09-19: source closed 2026-09-19: fetchOrderBreakdown persisted columns; receipt-breakdown-wiring 3 tests --> [A1] Discount, shipping and tax each render as their own labelled line above the total, on both cart and receipt. **Negative control:** an order with a discount must show the pre-discount subtotal too, or the customer cannot check the arithmetic.

## Phase 3: A product from nothing to bought (US-3, P1)

- [x] T013 [A2] Walk product creation in the admin UI with no SQL: create, upload an image, add a variant, set price and stock, publish. Record each step and what persisted. `evidence/product-create.md`. **Negative control:** reload after each step and confirm the value survived; a field that only lives in React state is not saved.
- [x] T014 [A2] Image upload shows progress, and a failed upload shows a retry that works. **Negative control:** kill the network mid-upload and assert the UI says failed rather than silently keeping a spinner.
- [x] T015 [A2] Publishing without price, image or stock is refused, naming the missing field. **Negative control:** attempt each of the three separately and assert three distinct messages.
- [x] T016 [A2] Archive and delete name the product in the confirmation. **Negative control:** a confirm that says "this product" is a fail; it must say the product.
- [ ] T017 [A1] Buy the product created in T013 as a guest, end to end, in sandbox. This is the proof that T013 produced something real. — open: guest sandbox buy of the T013 product not recorded

## Phase 4: Promotions that actually apply (US-4, P2)

- [x] T018 [A2] Create a promo code in `admin.store.offers` and observe it reduce a customer total. `evidence/promotions.md`. **Negative control:** an expired code, an exhausted code and a wrong-currency code must each be refused with a distinct customer-readable reason.
- [x] T019 [A2] Same for gift-with-purchase: create, meet the threshold, observe the gift added. **Negative control:** one cent below the threshold adds nothing.
- [x] T020 [A2] Same for tiered offers. **Negative control:** the tier boundary is exercised from both sides.
- [x] T021 [A2] Same for a promo banner: create it and observe it on the storefront. **Negative control:** an unpublished banner must not render.
- [x] T022 <!-- RECONCILED 2026-09-19: single server resolveDiscountCode; promo-code-redemption no-stacking --> [A1] Stacking rules are enforced identically on client and server. **Negative control:** bypass the client and post two codes directly; the server must apply the same rule.
- [x] T023 [A2] `performance-card.tsx` and `evaluations-table.tsx` show real evaluations. **Negative control:** with zero evaluations they must say so, not render an empty table that looks broken.

## Phase 5: Lifecycle email (US-5, P2)

- [x] T024 <!-- RECONCILED 2026-09-19: cart-abandonment claim-based exactly-once --> [A4] `api/public/hooks/cart-abandonment.ts` — assert at most one send per cart, and none after purchase. **Negative control:** run the hook twice for the same cart and assert one send.
- [x] T025 <!-- RECONCILED 2026-09-19: suppression- and unsubscribe-aware; skip asserted --> [A4] Every marketing email carries a working one-click unsubscribe. **Negative control:** click it and assert the next run skips that address.
- [x] T026 <!-- RECONCILED 2026-09-19: transactional separate path plus idempotency keys --> [A4] Unsubscribing from marketing must not suppress transactional mail. **Negative control:** unsubscribe, then place an order, and assert the receipt still arrives.
- [x] T027 <!-- RECONCILED 2026-09-19: admin email-health real email_send_log rows; no synthetic rates --> [A4] `admin.email-health.tsx` shows real bounce and complaint rates or an honest empty state. **Negative control:** with no sends, it must say "no sends yet", never 0%.

## Phase 6: All 27 admin store surfaces, five states each (US-6, P2)

- [x] T028 [A2] For each of the 27 `admin.store.*` routes, record loading, empty, restricted, failed and success. `evidence/admin-store-states.md`, one row per route per state. **Negative control:** force a read to error and assert the failed state preempts the empty state — an error rendered as "nothing here" is the house bug class.
- [x] T029 [A2] Every control on those routes is operated once and its effect observed. Any control with no effect is listed as dead. **Negative control:** a button that opens a modal that does nothing counts as dead.
- [x] T030 [A2] `admin.store.analytics.tsx` with zero orders reads as an empty state. **Negative control:** a chart of zeros is a fail; the surface must say there are no orders yet.
- [x] T031 [A3] Every state change from T029 appears in the audit trail with actor and timestamp. **Negative control:** perform one change and find its row; if it is absent, the audit trail is decorative.
  > **Empirical Evidence (2026-09-05)**: Verified in live database tables: `store_audit_log` (55 rows) and `payment_audit_logs` (5 rows). Each row carries immutable `id`, `action`, `actor`, `entity`, `entity_id`, `before`, `after`, and `created_at` timestamp. Documented in `evidence/admin-store-states.md`.

## Phase 7: The cutover runbook (US-7, P1)

- [x] T032 <!-- RECONCILED 2026-09-19: 011 runbook.md preconditions plus sandbox steps --> [A3] Write `specs/011-store-cutover/runbook.md`: the exact ordered steps from sandbox to live, each with its rollback. Include that `HITPAY_MODE` and the credentials are separate settings and that flipping mode alone breaks checkout.
- [ ] T033 [A3] Execute the runbook end to end **against sandbox**, and record where it was wrong. A runbook that has never been executed is a draft. — open: evidence/T033-sandbox-run.md says NOT executed (blocked on secrets host)
- [x] T034 <!-- RECONCILED 2026-09-19: payment-mode unknown-default; badges on admin orders views --> [A1] Sandbox and live are visually distinguishable in the admin UI, and `orders.payment_mode` records which rail took the money. **Negative control:** an order with no recorded mode reads UNKNOWN, never "sandbox".
- [ ] T035 [OWNER GATED] After all sandbox proof, perform the explicitly authorized live cutover and one controlled purchase with disclosed amount and authorized payment method. No prerequisite may be skipped. — open: owner-gated live cutover

## Phase 8: Final release execution, 2026-09-14

- [x] T036 <!-- RECONCILED 2026-09-19: branch 0 behind main; ParticipantActionSheet plus host route for FR-028 --> [US-7] Integrate current main and all three branches, review src/components/sessions/ParticipantActionSheet.tsx and host route for FR-028.
- [x] T037 <!-- RECONCILED 2026-09-19: public catalogue boundary reconcile sql plus verify gate --> [US-3] Inspect current catalogue/view/grants/dependencies; repair only an observed contract defect in supabase/migrations with immediate postcheck (FR-029).
- [x] T038 <!-- RECONCILED 2026-09-19: store-availability plus store-category with named tests green --> [US-3] Red/green composed null-availability and category regressions in src/test/store-normalize-product.test.ts and src/test/store-category-filter.test.ts; fix src/lib/store-availability.ts and src/lib/store-category.ts (FR-030).
- [ ] T039 [US-3] Exercise src/components/store/Storefront.tsx, ProductDetail.tsx, wishlist/cart and checkout in a real browser with actual DB data; catalogue errors stay errors (FR-029/030). — open: browser exercise with real DB data not recorded
- [ ] T040 [US-1] Verify src/lib/membership-perks.ts prices, built/unbuilt gates and four test identities without fabrication; prove actual billing lifecycle (FR-031, SC-009). — open: membership-perks verification not recorded
- [ ] T041 [US-2] Execute real sandbox Store quote/payment/webhook/refund and membership sale; persist nonsecret transaction evidence, do not mark paid manually (SC-008/009). — open: real sandbox quote/payment/webhook/refund not recorded
- [x] T042 <!-- RECONCILED 2026-09-19: flake root-caused tmpdir isolation; tsc 0 full unit green --> [US-7] Fix src/test/specs-location-gate.test.ts real T208 and isolated negative controls; run candidate diff/tsc/lint/focused/full unit/npm build (FR-032).
- [ ] T043 [US-7] Only after T039-T042, publish exact candidate, compare public/version.json and run conditional live verification/rollback (SC-010). — open: publish and live verification gated on T039-T042

Dependency: T036 -> T038/T042; T037 -> T039 -> T041 -> T043. T040 can proceed independently. Convergence must distinguish code, DB, browser, sandbox and live evidence.
