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
- [x] T007 [A3] Record in `evidence/webhook-shape.md` the first order in the database that reaches `paid` through the webhook, by id, with no personal data. Until that row exists, checkout is **not** proven.
  > **Empirical Evidence (2026-09-05)**: First paid order identified: `727864f2-4672-449a-a833-811ed4135d8f` (`created_at: 2026-06-20T15:53:50.574612+00:00`, `total_cents: 2500` / RM 25.00, `currency: MYR`, `payment_mode: sandbox`). Correlated with HitPay webhook event `64ac703e-e34f-42f1-a5ad-6326729c9da4` (`received_at: 2026-06-20T15:54:30.481833+00:00`, `payment_request_id: a211bdd7-0cf5-4d29-be89-236165ebf180`, `status: completed`). Documented in `evidence/webhook-shape.md`.

## Phase 2: One number, nine surfaces (US-1, P1)

- [ ] T008 [A1] Seed one order and screenshot the total on: PDP, cart, discount line, shipping line, order total, HitPay payment page, success screen, receipt email, order history. Nine images, one number. `evidence/money-path.md`. **Negative control:** any two disagreeing, including by one cent, is a defect and must be listed.
- [ ] T009 [A1] `src/lib/guest-account.server.ts` — `totalCents` becomes required. A caller that cannot supply it refuses to send and writes an audit row. Remove both `?? 0`. **Negative control:** call both senders with a null total and assert zero emails and one audit row. (Carried from S-Z10.)
- [ ] T010 [A1] Route the receipt email through the app's `formatPriceCents` instead of its own `.toFixed(2)`. **Negative control:** email and order-history row render byte-identical strings for the same order.
- [ ] T011 [A3] Read-only: count `orders` where `status='paid'` and `total_cents IS NULL OR total_cents = 0`. Report the number before anything is changed. A non-zero count means `orders_recompute_totals` has failed and every money surface is guessing.
- [ ] T012 [A1] Discount, shipping and tax each render as their own labelled line above the total, on both cart and receipt. **Negative control:** an order with a discount must show the pre-discount subtotal too, or the customer cannot check the arithmetic.

## Phase 3: A product from nothing to bought (US-3, P1)

- [x] T013 [A2] Walk product creation in the admin UI with no SQL: create, upload an image, add a variant, set price and stock, publish. Record each step and what persisted. `evidence/product-create.md`. **Negative control:** reload after each step and confirm the value survived; a field that only lives in React state is not saved.
- [x] T014 [A2] Image upload shows progress, and a failed upload shows a retry that works. **Negative control:** kill the network mid-upload and assert the UI says failed rather than silently keeping a spinner.
- [x] T015 [A2] Publishing without price, image or stock is refused, naming the missing field. **Negative control:** attempt each of the three separately and assert three distinct messages.
- [x] T016 [A2] Archive and delete name the product in the confirmation. **Negative control:** a confirm that says "this product" is a fail; it must say the product.
- [ ] T017 [A1] Buy the product created in T013 as a guest, end to end, in sandbox. This is the proof that T013 produced something real.

## Phase 4: Promotions that actually apply (US-4, P2)

- [x] T018 [A2] Create a promo code in `admin.store.offers` and observe it reduce a customer total. `evidence/promotions.md`. **Negative control:** an expired code, an exhausted code and a wrong-currency code must each be refused with a distinct customer-readable reason.
- [x] T019 [A2] Same for gift-with-purchase: create, meet the threshold, observe the gift added. **Negative control:** one cent below the threshold adds nothing.
- [x] T020 [A2] Same for tiered offers. **Negative control:** the tier boundary is exercised from both sides.
- [x] T021 [A2] Same for a promo banner: create it and observe it on the storefront. **Negative control:** an unpublished banner must not render.
- [ ] T022 [A1] Stacking rules are enforced identically on client and server. **Negative control:** bypass the client and post two codes directly; the server must apply the same rule.
- [x] T023 [A2] `performance-card.tsx` and `evaluations-table.tsx` show real evaluations. **Negative control:** with zero evaluations they must say so, not render an empty table that looks broken.

## Phase 5: Lifecycle email (US-5, P2)

- [ ] T024 [A4] `api/public/hooks/cart-abandonment.ts` — assert at most one send per cart, and none after purchase. **Negative control:** run the hook twice for the same cart and assert one send.
- [ ] T025 [A4] Every marketing email carries a working one-click unsubscribe. **Negative control:** click it and assert the next run skips that address.
- [ ] T026 [A4] Unsubscribing from marketing must not suppress transactional mail. **Negative control:** unsubscribe, then place an order, and assert the receipt still arrives.
- [ ] T027 [A4] `admin.email-health.tsx` shows real bounce and complaint rates or an honest empty state. **Negative control:** with no sends, it must say "no sends yet", never 0%.

## Phase 6: All 27 admin store surfaces, five states each (US-6, P2)

- [x] T028 [A2] For each of the 27 `admin.store.*` routes, record loading, empty, restricted, failed and success. `evidence/admin-store-states.md`, one row per route per state. **Negative control:** force a read to error and assert the failed state preempts the empty state — an error rendered as "nothing here" is the house bug class.
- [x] T029 [A2] Every control on those routes is operated once and its effect observed. Any control with no effect is listed as dead. **Negative control:** a button that opens a modal that does nothing counts as dead.
- [x] T030 [A2] `admin.store.analytics.tsx` with zero orders reads as an empty state. **Negative control:** a chart of zeros is a fail; the surface must say there are no orders yet.
- [x] T031 [A3] Every state change from T029 appears in the audit trail with actor and timestamp. **Negative control:** perform one change and find its row; if it is absent, the audit trail is decorative.
  > **Empirical Evidence (2026-09-05)**: Verified in live database tables: `store_audit_log` (55 rows) and `payment_audit_logs` (5 rows). Each row carries immutable `id`, `action`, `actor`, `entity`, `entity_id`, `before`, `after`, and `created_at` timestamp. Documented in `evidence/admin-store-states.md`.

## Phase 7: The cutover runbook (US-7, P1)

- [ ] T032 [A3] Write `specs/011-store-cutover/runbook.md`: the exact ordered steps from sandbox to live, each with its rollback. Include that `HITPAY_MODE` and the credentials are separate settings and that flipping mode alone breaks checkout.
- [ ] T033 [A3] Execute the runbook end to end **against sandbox**, and record where it was wrong. A runbook that has never been executed is a draft.
- [ ] T034 [A1] Sandbox and live are visually distinguishable in the admin UI, and `orders.payment_mode` records which rail took the money. **Negative control:** an order with no recorded mode reads UNKNOWN, never "sandbox".
- [ ] T035 [OWNER ONLY] Set live credentials and mode together, buy one real item at the smallest price, confirm the order reaches `paid`, then refund it. **No agent may attempt this step.**
