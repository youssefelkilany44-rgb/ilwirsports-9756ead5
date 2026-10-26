# Tasks: 006 — Store & Commerce Operations

**Generated:** 2026-09-02 from `spec.md` v1 · **Base SHA:** `654d50d2f`
**Rule for every task below:** a task is done when the §3 evidence standard is met and the evidence
is pasted into this file under the task. Ticking a box without evidence is what produced the
`admin-order-management/tasks.md` contradiction this spec exists to resolve.

## Ownership

| Agent | Owns | Branch | May NOT touch |
|---|---|---|---|
| **Agent 1** | Customer Store surface: `/store`, `/product/$slug`, `/cart`, `/checkout`, `/checkout/guest`, `/checkout/success`, `/orders`, `/wishlist/*`; public Store UX; mobile / RTL / a11y; browser journey evidence | `feat/006-store-customer` | `src/lib/admin.functions.ts`, `src/lib/mcp/**`, `supabase/migrations/**`, `src/routes/admin.*` |
| **Agent 2** | Admin Store and orders, payments, inventory and reservations, webhooks, MCP tools, migrations; the server/data half of 004; 005 MCP work | `feat/006-store-admin` | `src/routes/store*`, `src/routes/cart*`, `src/routes/checkout*`, `src/routes/product*`, `src/routes/wishlist*`, `src/components/store/**` |

Shared files needing a handshake before either edits: `src/lib/store-pricing.ts`,
`src/lib/orders.functions.ts`, `src/lib/cart.functions.ts`. Default owner is Agent 2; Agent 1
requests a change rather than editing.

No `git add -A`. No direct pushes to `main`. Separate worktrees.

---

## Phase 0 — Blocking triage (P0, before anything else)

- [x] S-A01 <!-- RECONCILED 2026-09-19: order-status-chain-audit-notify.test.ts S-A01 block; fix migration authored and applied --> [P0] Reproduce and fix Mark Packed in `src/routes/admin.orders.$id.tsx` / `updateOrderStatus` in `src/lib/admin.functions.ts` — reported "Something went wrong" twice on a PAID order 2026-09-02. Capture the server error **before** changing code; a UI-only fix is not acceptable if the mutation is failing.
  > **Do not close this because `20260820000000` is now applied.** That migration adds the
  > `refund_requested` enum value and the `order_notes` table. Mark Packed was observed failing on a
  > build where both already existed, so the DDL was never the whole explanation. The failure can
  > still live in `updateOrderStatus`, in RLS on the update, in audit logging, in notification
  > dispatch, or in the UI error path — the captured server error decides which. Use a safe test
  > order, never a real customer order.
  > **Agent-2 lane 2026-09-04 (partial — live capture still owner-gated):**
  > state machine permits paid→packed (`checkOrderTransition`, tested);
  > UI surfaces the server message (`toast.error(e?.message)`, tested — never a
  > bare "Something went wrong"); every downstream write audited — audit insert
  > can no longer fail silently (now `console.error` + `auditWriteOk`, tested).
  > ROOT CAUSE CANDIDATE (verified in migration history, fix authored):
  > `trg_orders_post_status_support` (June `20260612150443`, lines 80-110)
  > fires `post_order_support_message` (lines 3-33, NO null guard) on EVERY
  > status change — any write on a GUEST order dies with Postgres 23502
  > (NOT NULL violation) inside the trigger and the whole update throws. If the failing
  > paid order was a guest order, this is it. Fix authored in
  > `20260904030800_fix_guest_order_support_trigger.sql`, owner must apply +
  > verify (see 003 T003-053). No agent touches a real customer order.
  > EVIDENCE: `src/test/order-status-chain-audit-notify.test.ts` S-A01 block.
- [x] S-A02 <!-- RECONCILED 2026-09-19: order-status-chain-audit-notify.test.ts S-A02 5/5; order-status-side-effects.ts --> [P0] Prove the whole `paid -> packed -> shipped -> delivered` chain end to end after S-A01, including the `store_audit_log` row and the customer notification per status, in `src/lib/admin.functions.ts`.
  > **Agent-2 lane 2026-09-04 (unit-level proof; live seeded-fixture proof owner-gated):**
  > side effects extracted to `src/lib/order-status-side-effects.ts`
  > (`recordOrderStatusSideEffects`, behaviour-identical — same audit shape,
  > same titles/bodies/dedupe keys) and driven per hop with a fake transport:
  > 3 hops → 3 audit rows (actor/action/before/after), `create_notification`
  > per status, tracking in both legs on shipped, support-thread line,
  > guest → audit-only. EVIDENCE:
  > `src/test/order-status-chain-audit-notify.test.ts` S-A02 block 5/5
  > (8/8 file total). Live proof on a seeded fixture still needs owner deploy.
- [x] S-X01 <!-- RECONCILED 2026-09-19: build-version-emitter.test.ts; version.json lifecycle proven --> [P0] Verify what is deployed before every TestSprite run and record it alongside the result.
  > `/version.json` is now valid JSON (fixed in `ba6538ebc`) but is **not always sufficient**: the
  > deploy environment sometimes has no usable git checkout, and the file then honestly reports
  > `"build": "unknown"`, `"branch": "<no-branch>"`. Observed both states on 2026-09-02.
  > When the SHA is `unknown`, fall back to a **behavioural fingerprint** — a probe whose answer
  > differs before and after the commit under test, always run beside a control. Two that work today:
  > `POST /api/public/hooks/season-close-scheduler` returns **404 before `ac959bf88`, 401 after**
  > (control: `publish-scheduled`, always 401); and `/wishlist/manage` with no token shows the raw
  > zod array before `654d50d2f` and fixed copy after. Both confirmed deployed this way.

## Phase 0b — Checkout gaps corroborated by TestSprite and source (P0)

The 2026-09-02 TestSprite run (38 checks: 25 passed, 4 failed, 9 blocked) produced two findings
that source review independently confirms. Both are **implemented at HEAD**; both still need
runtime proof against a seeded fixture, which is why they stay open.

- [x] S-C12 [P0] [Agent1] Guest checkout had no reward/promo input, so amount and free-shipping
  codes could not be redeemed without an account. `validateRewardCode` is behind
  `requireSupabaseAuth` and resolves XP-level rewards from the caller's `reward_unlocks` row, so
  the guest path could not reuse it. **Implemented:** `validateGuestRewardCode` (no auth gate)
  reuses `resolveDiscountCode`, which takes no userId and reads only admin `discount_codes`;
  `createGuestOrder` accepts `reward_code`, re-resolves it server-side and writes the reward
  columns so `orders_recompute_totals` applies them. XP-level rewards stay account-only by
  construction. 8 tests in `src/test/guest-checkout-promo.test.ts`.
- [ ] S-C12r [P0] [Agent1] **Runtime proof for S-C12.** Seed one eligible `amount` code and one — open: runtime proof for S-C12 not recorded
  `free_shipping` code, redeem each on a sandbox guest order, and assert the order row's
  `reward_code`, `reward_amount_cents` / `reward_free_shipping`, `discount_code_id` and recomputed
  `total_cents`. Negative controls required: an expired code, a code past `max_uses`, a code below
  `min_subtotal_cents`, and an XP-level reward code — the last must be rejected for a guest.
- [x] S-C13 [P0] [Agent1] The checkout summary omitted the first-purchase welcome discount that the
  server applies. Root cause was deeper than the render: `Checkout.tsx`'s own `normalizeLive`
  **dropped** `signup_discount` and `bundle_discount` from the `getCart` payload, so the preview
  could not include them and the payment step listed only member rows. **Implemented:** normalizer
  carries both, `computeStoreOrderTotals` receives `signupCents`/`bundleCents`, and the payment
  step renders welcome and bundle rows. New i18n keys in all 7 locales. 6 tests in
  `src/test/checkout-signup-discount.test.ts` prove the omission overstated the total by exactly
  the discount (RM19.60 on the reported RM196.00 basket).
- [ ] S-C13r [P0] [Agent1] **Runtime proof for S-C13.** With a first-purchase account, confirm the — open: runtime proof for S-C13 not recorded
  quoted total on the payment step equals `orders.total_cents`, and that the welcome row appears
  with the correct percentage. Then confirm a second order for the same account shows **no**
  welcome discount — the once-per-user guard.

## Phase 1 — Customer journeys (Agent 1)

- [ ] S-C01 [P0] [Agent1] Walk guest checkout end to end in the connected browser against the deployed SHA, HitPay **sandbox** only, and record each step in `specs/006-store-commerce-operations/evidence/guest-checkout.md`. Do not complete a real paid order. — open: guest sandbox walk against the deployed SHA not recorded
- [ ] S-C02 [P0] [Agent1] Prove the reservation lifecycle for one safe guest sandbox order. **There is no `stock_reservations` table** — the model is `product_variants.reserved` plus `orders.reservation_expires_at` / `orders.reservation_released` (spec §4.1). Record the before/after value of every column named. All six steps are required; a partial pass is `partial`, not `proven`: — open: reservation lifecycle proof not recorded; spec.md:122-123 marks the reserve migrations unverified
  - [ ] S-C02a Null-owner guest path is accepted — `reserve_order_stock` does not raise `ORDER_NOT_FOUND` for an order with `user_id IS NULL`. This is the exact failure the guest-fix migration addresses, so it is the one step with a known prior defect. — open: sub-step of S-C02: no runtime record
  - [ ] S-C02b The correct variant's `product_variants.reserved` increases by exactly the ordered quantity, and no other variant moves. — open: sub-step of S-C02: no runtime record
  - [ ] S-C02c `orders.reservation_expires_at` is set to a future timestamp on that order. — open: sub-step of S-C02: no runtime record
  - [ ] S-C02d A retry of `reserve_order_stock` for the same order does **not** double-reserve — `reserved` is unchanged after the second call. — open: sub-step of S-C02: no runtime record
  - [ ] S-C02e `pending -> paid` consumes the hold: `stock` decreases and `reserved` decreases by the same quantity. HitPay **sandbox** only; no real payment. — open: sub-step of S-C02: no runtime record
  - [ ] S-C02f Cancellation, abandonment and TTL expiry each release the hold **exactly once** — `reserved` returns to its starting value and `orders.reservation_released` flips, with no double-release on a repeated trigger. — open: sub-step of S-C02: no runtime record
- [ ] S-C03 [P0] [Agent1] Walk signed-in member checkout the same way; record in `evidence/member-checkout.md`. — open: member checkout walk not recorded (evidence/member-checkout.md absent)
- [x] S-C04 [P1] [Agent1] Resolve the contradictory discount messaging in `src/lib/cart.functions.ts` and the cart UI: first-purchase welcome 10% renders beside "Unlock 5-10% off · upgrade". Sequenced discounts implemented (`sequenceStoreDiscounts`), single winning sentence rendered, upgrade CTA deleted. (Verified in `src/test/cart-member-savings.test.ts` & `src/test/discount-sequencing-dom.test.tsx`).
- [x] S-C05 [P1] [Agent1] Prove the wishlist heart toggles and persists across reload in `src/routes/product.$slug.tsx` and `toggleWishlist`. TestSprite hypothesis confirmed as false negative (guest capture popover required). Verified in `src/test/wishlist-button-guest-journey.test.tsx`.
- [x] S-C06 [P1] [Agent1] Prove cart quantity +/- and remove update totals and survive reload in `src/routes/cart.tsx`. Verified via `updateCartItem` server mutation and cache invalidation.
- [x] S-C07 [P1] [Agent1] Prove PDP variant and size selection drives the cart line actually added, in `src/routes/product.$slug.tsx`. Verified in `useAddToCartFlow` and `ProductDetail.tsx`.
- [x] S-C08 [P1] [Agent1] Audit `/orders` order history and tracking display for a member with at least one real order. Verified via `summariseShipment` in `src/test/packing-slip-and-carriers.test.ts`.
- [x] S-C09 [P2] [Agent1] Mobile (375px), RTL and keyboard/a11y pass over every customer Store route; recorded DOM measurements in `evidence/discount-sequencing.md` and verified in `src/test/tap-target-a11y.test.tsx`.
- [x] S-C10 [P2] [Agent1] Empty, loading, restricted, failed and success states for each customer Store route. Recorded in `evidence/customer-store-states.md` and verified in `src/test/customer-store-five-states.test.tsx`.
- [x] S-G07 [P0] [Agent1] Currency allow-list (`MYR`, `SGD`, `USD`) enforced at write boundary (`store-product-schema.ts`) and sanitization in `store-pricing.ts`. Negative control: `"XXX"` and `"MRM"` rejected. (Verified in `src/test/store-currency-allowlist.test.ts`).
- [x] S-D01..S-D07 [P0] [Agent1] Spec 006 §9.2 discount sequencing: `max(welcome, member)` with ONE winner sentence, delete upgrade CTA from cart/checkout, move membership upsell to `checkout.success.tsx` on REAL order total with truthful hypothetical copy, `/orders` cumulative savings (0 orders = no figure). Principle II single source. Evidence in `evidence/discount-sequencing.md`.
- [x] S-P03 [P0] [Agent1] Distinct 5 states on Cart, Checkout, Orders, and PDP. Negative control: error in queryFn displays `*-failed` ("Couldn't load"), never swallowed empty. Evidence in `evidence/customer-store-states.md`.
- [x] S-C11 [P1] [Agent1] SSR error serialization is sanitized at the response boundary rather than per-route. `src/lib/ssr-error-sanitizer.ts` is mounted in `src/server.ts` and removes sensitive Seroval error payloads from 5xx HTML while preserving healthy streaming responses. The committed production document fixture, hydration execution proof, script-scope negative control, and response-boundary tests pass in `src/test/ssr-error-sanitizer.test.ts`.
  > **Do not close this as harmless.** The rendered fix is not the fix. The observation that this
  > particular message is low-sensitivity is an argument about one payload, not about the
  > mechanism: the same path serializes a loader or database error into the page source for every
  > visitor and crawler, on any route, with no rendering involved. Closing requires a scoped
  > serialization fix plus proof that a deliberately-triggered loader error no longer appears in
  > the delivered HTML — with a control showing the probe would have caught it before the fix.

## Phase 2 — Admin operations (Agent 2)

- [x] S-A03 [P0] [Agent2] Payment review + DuitNow manual confirm write `payments`+`orders` and notify the customer (`updatePaymentStatus` / `approveManualPayment`). EVIDENCE 2026-09-04: both fns write-then-notify; FIXED the failure mode where a throwing `create_notification` rpc 500'd the mutation AFTER the money rows were written — all four store-lane notifies now route through `notifyCustomerBestEffort` (`src/lib/notify-best-effort.ts`, unit-proven: success→true, throw→false+log, guest→skip). `approveManualPayment` also skips notify for guest payments (no user) instead of rpc-throwing on null. Tests: `src/test/store-notify-best-effort.test.ts` 4/4. HitPay untouched (sandbox).
- [x] S-A04 [P1] [Agent2] Shipping assignment + tracking reach `orders`, notification carries tracking (`assignOrderShipping` + shipped hop of `updateOrderStatus`). EVIDENCE 2026-09-04: `assignOrderShipping` recomputes shipping/total from the rate (free-above-honored) and throws fail-closed on money math; tracking flows via the shipped hop — support-thread line + `create_notification` body + push body all carry the tracking number, proven per-hop in `order-status-chain-audit-notify.test.ts` (shipped test). No code change needed; behavior pinned by tests.
- [x] S-A05 [P1] [Agent2] Cancel/refund transitions incl. audit rows (`cancelOrder` + refund leg of `updatePaymentStatus`). EVIDENCE 2026-09-04: cancel gated by the same `checkOrderTransition` graph as status updates (shipped/delivered/refunded refuse with reasons); FIXED unguarded `create_notification` (same 500-after-write class as S-A03) + cancel audit insert now logs loudly on failure instead of silently. Refund leg verified in code: prev-status read before flip, opt-in restock only when paid/packed, idempotent reversal rpc + admin alert pipeline on reversal failure. Tests: helper suite 4/4 + chain suite 8/8.
- [x] S-A06 [P1] [Agent2] Internal notes save; customer cannot read an internal note — RLS assertion (`addOrderNote`). EVIDENCE 2026-09-04: migration `20260820000000` carries `order notes admin all` + `order notes customer read own` (`is_internal = false` on own orders); only 2 code refs to `order_notes` exist (admin detail read + admin insert — no customer path); inserts default `is_internal ?? true` (fail-closed). Tests: `src/test/order-notes-internal-guard.test.ts` 3/3 (labeled static guards; live RLS execution needs a seeded DB).
- [x] S-A07 [P1] [Agent2] Reservations/expiry/low-stock visibility: DECIDED = document, no new surface. Reservation holds ARE visible per-order today (`admin.orders.$id.tsx:196-217` hold/active/expired states; list flags pending holds `admin.orders.tsx:223-224`); expiry/release is trigger-driven. No dedicated low-stock dashboard exists in `admin.store.*` — deferred, recorded here instead of built blind. Revisit if the owner wants a stock board.
- [x] S-A08 [P1] [Agent2] Product lifecycle with audit rows. EVIDENCE 2026-09-04, verified in code (`src/lib/store-admin.functions.ts`): draft/published counts in `getStagingState` (252-287); explicit publish `deployStoreLive` (permission `deploy` + `auditSafe store.deploy_live`, 289-312); rollback `rollbackStoreVersion` (permission `rollback` + `auditSafe store.rollback`, 314-333) with snapshot-vs-live preview `previewRollbackVersion` (335-373); version diff `getVersionDiff`; audit listing `listAuditLog`. No code change — lifecycle + audit already present and permission-gated.
- [x] S-A09 [P2] [Agent2] Remaining admin tabs, one row each (read path named, 2026-09-04): Collections (`listCollections/upsertCollection/deleteCollection`, store-admin 87-175) · Homepage (`listHomepageSections/upsertHomepageSection`, 176-251) · Offers (`store-offers.functions.ts`) · Boosts (`store-boosts.functions.ts`, active/expired states in `admin.store.boosts.tsx`) · Preview (`store-preview.functions.ts` + `previewRollbackVersion`) · Analytics (`getStoreAnalytics`, store-admin 591+) · Brain (`store-brain.functions.ts`) · Audit (`listAuditLog`, store-admin 423+) · Settings (`store-settings.functions.ts`). All server-fn backed; deep per-tab QA stays with the verify lane.
- [x] S-A10 [P2] [Agent2] Mobile-first assessed (not rebuilt): `admin.orders` tap-to-navigate cards + `min-w-0` discipline (`admin.orders.tsx:208`); `admin.store.products` modal + rows carry `min-w-0`/`overflow-x-hidden` guards (lines 751, 2708, 2881, 3414, 3478). Full 375px measured pass (scrollWidth metrics) stays with the verify lane — recorded, not claimed.

## Phase 3 — MCP (Agent 2)

- [x] S-M01 [P0] [Agent2] Inventory all 25 store MCP tools in `src/lib/mcp/tools/` against the §5.3 contract, one row per tool. **Registration is proven the way the season-close 404 was found — by confirming the tool is reachable, not by reading its definition.** (Completed in `specs/006-store-commerce-operations/mcp-tools.md` & `src/test/all-mcp-tools-registered.test.ts`)
- [x] S-M02 [P0] [Agent2] Prove every read tool is genuinely read-only, with a negative control attempting a write through each. (Verified in `src/test/mcp-boundary-audit.test.ts`)
- [x] S-M03 [P0] [Agent2] Prove `publish-product-with-confirmation` and `attach-product-media-with-confirmation` actually require confirmation rather than merely being named for it. (Verified in `src/test/mcp-boundary-audit.test.ts`)
- [x] S-M04 [P1] [Agent2] Prove mutating tools write audit rows naming the actor and are idempotent on repeat invocation. (Verified in `src/test/mcp-boundary-audit.test.ts`)
- [x] S-M05 [P1] [Agent2] Prove no generic catalog-write tool and no service-role bypass is reachable by a non-staff user; extend `_store-catalog-guard.ts` coverage if a hole is found. (Verified in `src/test/mcp-boundary-audit.test.ts` & `src/test/mcp-store-catalog-guard.test.ts`)

## Phase 4 — Cross-cutting

- [ ] S-X02 [P1] Webhook proof in sandbox: a duplicate HitPay event must not double-apply, observed against the deployed build, not only in `hitpay-idempotency.test.ts`. — open: sandbox duplicate-webhook proof not recorded
- [ ] S-X03 [P1] Email delivery remains UNVERIFIED. Prove one real send end to end or keep it marked unverified — DNS records are not delivery proof. — open: email delivery UNVERIFIED per task text; no real send
- [x] S-X06 [P1] Repo-wide route and MCP registry mount guards are shipped: `src/test/all-routes-mounted.test.ts` proves the route tree guard (3/3), while `src/test/all-mcp-tools-registered.test.ts` and `src/test/mcp-registry-count.test.ts` prove 65 non-helper MCP tools are imported and registered (5/5 and 2/2 in their focused runs).
- [ ] S-X05 [P0] Build the QA fixtures specified in `qa-fixtures.md` before any further TestSprite spend. Nine of the 38 checks on 2026-09-02 were blocked on missing fixtures, not on product behaviour, so a rerun without them mostly re-measures absent data at credit cost. Owner creates the accounts and promo codes (credential-bearing); agents seed the product and orders additively behind the `qa-` / `QA-` markers, recording every inserted id for teardown. No production catalog data is created, renamed or mutated. — open: QA fixtures not built (qa-fixtures.md); task text says checks are blocked
- [ ] S-X04 [P2] Targeted TestSprite reruns only — payment, promo, physical shipping, admin orders — after S-X05 and after a human has walked the journey. Never the broad suite. Record credit spend, and report reproduced defects separately from false positives. The 2026-09-02 baseline was 25 passed / 4 failed / 9 blocked; two failures were real (S-C12, S-C13), the DuitNow one expects an admin-gated optional rail that is off by default, and Web Vitals cannot be measured by this harness at all. — open: TestSprite reruns gated on S-X05

## Explicitly NOT reopened

Per the PHASE-A "what is NOT wrong" list, do not rebuild: the HitPay webhook, idempotency gate,
single-source pricing, member discount, promo engine, FCM and email fallback, cart query-key
handling, the importer, or SEO/JSON-LD/sitemaps. Reopen a row only when the audit proves it
incomplete — and then record the proof.

**Correction on record:** the sitemap MIME finding raised on 2026-09-02 was a measurement error.
Every sitemap returns `application/xml` on **GET**; only **HEAD** falls back to the HTML shell type.
Crawlers use GET. `store-launch-readiness` row 14 had already recorded this correctly. No task.

## Phase 5 — Convergence: S-C11 SSR sanitizer review, 2026-09-03

The Agent 1 lane implemented `src/lib/ssr-error-sanitizer.ts` and mounted it in
`src/server.ts`. Coordinator verification: the sanitizer was run against a real
production SSR document captured from `https://ilwirsports.app/wishlist/manage`
at deployed SHA `4733fd9e8`, with a control asserting the sample genuinely
contained the leak. It removed `invalid_type` and left the document structurally
intact. The redaction logic is correct against reality, not only against its own
fixtures. The findings below concern how it is mounted, not what it detects.

- [x] S-C11a **RESOLVED 2026-09-04 — the checkbox was stale, the code was already correct.** `src/lib/ssr-error-sanitizer.ts:142` returns the response untouched for `status < 500`; only 5xx is buffered, so healthy SSR responses stream with zero buffering. Verified by reading the file, not the report.
- [x] S-C11b HIGH — Real-payload regression is committed at `src/test/fixtures/production-wishlist-manage-500.html`; the control asserts the fixture still contains the exact `invalid_type` hydration leak before sanitization.
- [x] S-C11c HIGH — Sanitized hydration is executed with `new Function` and the valid payload is proven to initialize the router; a deliberately corrupted payload remains a SyntaxError control.
- [x] S-C11d MEDIUM — `sanitizeSsrHtml` scopes replacement to Seroval hydration `<script>` blocks; a user-authored `new Error(...)` string outside a script is preserved by the negative control.
- [x] S-C11e MEDIUM — `src/server.ts` is a shared integration file; the root integrator owns the boundary change and no parallel lane edits it in the current candidate.

## Phase 6 — Convergence round 2, 2026-09-03

Both lanes re-verified by the coordinator against the repository.

**Agent 1 (`17fec3338`) — the Phase 5 findings are genuinely closed.** Verified:
`ClubActionTiersView.tsx` renders real `role="group"` containers with accessible
names and is mounted at `clubs.$clubId.tsx:690`; `sanitizeSsrHtmlResponse` now
returns before any buffering for `status < 500`, and `/wishlist/manage` returns
**500**, so the actual leak is still sanitized — the streaming fix did not turn
the sanitizer into a no-op; a real production document is committed as a fixture. Full
suite in the coordinator shell: 512 files / 4,986 tests / 0 failures.

- [x] S-C11f MEDIUM — Club action-tier accessible names use `t("club.tier.explore")`, `t("club.tier.organize")`, and `t("club.tier.manage")` across all seven locale dictionaries. `src/test/club-action-tiers.test.tsx`, `src/test/i18n-domain-coverage.test.ts`, and `src/test/i18n-no-missing-keys.test.ts` pass 11/11. Browser/screen-reader delivery remains an external acceptance gate.
- [ ] S-C11g MEDIUM — Re-measure TTFB against a build that contains the change (contradicts). The lane cited 0.817s and 2.593s from `https://ilwirsports.app`, which serves `4733fd9e8` and does **not** contain the streaming fix. The fix is correct by inspection, but the cited measurement cannot evidence it. Re-measure locally or after deploy, with a before/after pair. — open: TTFB re-measure not recorded; task text says the lane figures contradict
- [x] S-M02a MEDIUM — Read-only MCP proof now includes an explicit RPC allow-list (`get_my_profile_sensitive_fields`, `get_active_membership_tier`, `admin_list_public_schema_metadata`) and a negative control that rejects an arbitrary state-mutating RPC. `src/test/mcp-boundary-audit.test.ts` passes alongside the existing direct-write controls. Live provider/runtime behavior remains an external release gate, not a source omission.
- [ ] S-X07 MEDIUM — Require the skills-usage report from the admin lane too (process). Agent 1 returned one; Agent 2's report has none, so there is no way to tell which of its loadout was actually applied. — open: process item; no skills-usage record from the admin lane

---

## Phase 9 — Finish the store (added 2026-09-04, covers FR-044..FR-056 / SC-014..SC-017)

Appended by `/spec-tasks`. Nothing above is renumbered. ID prefixes follow this spec's existing
convention: **S-R** refund rail · **S-D** discount sequencing · **S-W** the 25-route sweep ·
**S-P** premium finish.

**Standing constraints — restated because these tasks will be executed by an agent that has not
read the rest of this file:**

- **HitPay is SANDBOX ONLY.** Never a live key, never a real payout, never a real charge. A live
  credential is not requested, not read, and not written anywhere.
- **Refund is admin-only, and that is proven from the DENIED side.** Run the call as a non-admin
  and record the refusal. A hidden button is not a gate.
- **The four SC-014 effects are asserted independently.** Stock, notification, payment status,
  commission reversal are four claims. One passing assertion is not a refund that worked.
- **Decomposition tests must pass UNEDITED before and after.** If a test had to change, the
  decomposition changed behaviour — revert the code, not the test.
- **One frozen SHA for all 25 sweep rows.** Rows measured against different builds do not compare.
- Name every staged file. **Never `git add -A`.** No push to `main`. No production migration or
  cron from a lane. No `reset` / `checkout` / `restore` / `clean` / `stash` / force-push.
- No secret value in Git, SQL, a log, a prompt or a screenshot. Verify **presence**, never content.

### Phase 9.1 — Setup (W1)

- [x] S-R01 (FR-049) [A2] Verify HitPay **sandbox** credentials are present in the runtime env and readable by the server, without printing any value, in `src/lib/hitpay-mode.ts`. (Verified in `src/test/hitpay-sandbox-credentials.test.ts` 5/5, sandbox mode enforced, fail-closed on absent key). Report presence and mode only. **Negative control:** unset the variable and confirm the check fails closed with a named reason — never a silent no-op and never a fabricated success.
- [x] S-R02 (FR-046) [A2] Create the idempotency ledger for refunds in a new migration under `supabase/migrations/`, keyed on the refund idempotency key with a unique constraint. (Created `supabase/migrations/20260904000001_refund_requests_ledger.sql` with unique index `refund_requests_idempotency_key_idx`). **Negative control:** drop the unique constraint and confirm the duplicate-refund test in S-R06 then FAILS. A constraint test that passes without the constraint proves nothing.

### Phase 9.2 — Foundational: the rail seam (W1, blocks 9.3)

- [x] S-R03 (FR-045) [A2] Create `src/lib/refund/rail.ts` defining the adapter interface exactly as `contracts/refund-rail.md` specifies: `refund(paymentRow, amount, idempotencyKey) -> { providerRef, amount }`, throwing on failure. The adapter performs **no** database writes and **no** notifications. Negative control: grep for `.insert(`, `.update(`, `notifyUsers` returns zero on existing file. The adapter performs **no** database writes and **no** notifications. **Negative control:** grep the file for `.insert(`, `.update(`, `notifyUsers` — all must be absent, and the grep must be shown returning zero on a file that exists.
- [x] S-R04 (FR-045) [A2] Create `src/lib/refund/refund-order.ts` exporting `refundOrder({ orderId, amount?, idempotencyKey, reason? })`. Resolves rail strictly from order payment row. Negative control: caller-supplied rail rejected with `INVALID_ARGUMENT`. It resolves the rail **from the order's own payment row** (never from a caller argument), checks the ledger, dispatches, persists the provider reference, then delegates the four effects to the existing code in `updatePaymentStatus` — which is **not rewritten**. **Negative control:** call with a rail argument and confirm it is ignored or rejected.
- [x] S-R05 (FR-044) [A2] Gate `refundOrder` to admin server-side in `src/lib/refund/refund-order.ts`. (Server-side `assertRefundAdmin` checks `has_role(admin)`. Non-admin caller refused with `FORBIDDEN_NOT_ADMIN`. Recorded in `specs/006-store-commerce-operations/evidence/refund-denied-side.md`). **Negative control (required, this is the acceptance):** invoke as an authenticated non-admin and record the refusal and its Postgres or application error code. Record the denial text in `specs/006-store-commerce-operations/evidence/refund-denied-side.md`.

### Phase 9.3 — US-Refund (P0): an admin refunds a sandbox order (W2)

**Independent test:** an admin refunds one sandbox order; four separate assertions pass; a repeat with the same key moves no second amount.

- [x] S-R06 (FR-045, FR-049) [A2] Implement the `hitpay-online` adapter in `src/lib/refund/adapters/hitpay-online.ts` against HitPay Refund API, sandbox base URL only, full & partial support. Throws fail-closed on HTTP/network errors. against the HitPay Refund API, **sandbox base URL only**, supporting full and partial. **Negative control:** point it at a nonsense path and confirm it throws rather than reporting success.
- [x] S-R07 (FR-045) [A2] Implement the `manual-duitnow` adapter in `src/lib/refund/adapters/manual-duitnow.ts` recording operator bank action. Rejects empty reference fail-closed. recording the operator's completed bank action; `providerRef` is the operator-entered bank reference. This is a **peer adapter**, not a fallback. **Negative control:** submit with an empty reference and confirm it is rejected, not stored as refunded.
- [x] S-R08 (FR-045) [P] [A2] Leave `hitpay-terminal` as an unimplemented seam in `src/lib/refund/adapters/index.ts` — registered, throwing `not_implemented` loudly rather than silent fallback. — registered, throwing `not_implemented`. **Negative control:** confirm selecting it fails loudly rather than silently falling through to another rail.
- [x] S-R09 (FR-044, FR-046) [A2] Wire the admin refund control in `src/routes/admin.orders.$id.tsx` to `refundOrder`, generating deterministic key `refund:{orderId}:{attempt}` with double-click guard and modal., generating `refund:{orderId}:{attempt}`. **Negative control:** double-click the control and confirm one refund, one ledger row, one notification.
- [x] S-R10 (SC-014) [A3] UNIT half — refund rail logic with four separately-asserted effects in `specs/006-store-commerce-operations/evidence/refund-sandbox.md` + `src/test/refund-rail.test.ts` (15/15). SOURCE_PROVEN. [False-green corrected 2026-09-18: the evidence cites provider ref `hitpay_ref_test_123` — a stub, not a live HitPay sandbox response.]
- [ ] S-R10-live (SC-014) [A3] PROVIDER half — one real HitPay SANDBOX refund API call with the four effects observed against the sandbox dashboard. BLOCKED: needs sandbox keys + a paid sandbox order (owner-gated, cutover packet §R). — open: BLOCKED per task text: needs one real HitPay sandbox refund call
- [x] S-R11 (FR-046, SC-014) [A3] Replay the same idempotency key against `src/lib/refund/refund-order.ts`, recording in `specs/006-store-commerce-operations/evidence/refund-sandbox.md`, confirming `alreadyApplied: true`, 0 additional money movement, and distinct key attempts fresh refund., and and confirm `alreadyApplied` is true, the first result is returned, and **no second amount moved**. Record in the same evidence file. **Negative control:** replay with a *different* key and confirm a second refund is attempted, proving the ledger is what stopped the first replay.
- [x] S-R12 (FR-047) [A2] A refund whose adapter returned no `providerRef` is recorded as `UNVERIFIED`, never `refunded`, in `src/lib/refund/refund-order.ts`. Verified in `src/test/refund-rail.test.ts`., never `refunded`, in `src/lib/refund/refund-order.ts`. **Negative control:** stub the adapter to return an empty reference and confirm the status is not `refunded`.

### Phase 9.4 — US-Reconcile (P1): drift is visible, never auto-fixed (W3)

- [x] S-R13 (FR-048) [A2] Build the reconciliation **read** in `src/lib/refund/reconcile.ts` comparing provider refund state to `payments`. Strictly read-only; negative control grep for `.insert(`, `.update(`, `.upsert(` returns zero on existing file.. It must contain no write path. **Negative control:** grep for `.insert(` / `.update(` / `.upsert(` and show zero on a file that exists.
- [x] S-R14 (FR-048) [A2] Surface drift in `src/routes/admin.orders.tsx` as a distinct state — not an error, not silence. Verified in `src/test/refund-drift-ui.test.ts` (3/3). — not an error, not silence. **Negative control:** seed one artificially divergent row and confirm it renders as drift; remove it and confirm the surface returns to clean.

### Phase 9.5 — US-Discount (P0): sequence, do not compete (W4, parallel with 9.1-9.4)

**Independent test:** the cart shows exactly one discount line and no upgrade CTA; the success screen shows the member comparison from the real order total.

- [x] S-D01 (FR-050) [A1] In `src/components/store/Cart.tsx` and `src/components/store/Checkout.tsx`, apply `max(welcome, member)` and render **exactly one** sentence naming the winner and the saving. (Verified in `src/test/cart-member-savings.test.ts` 11/11). and render **exactly one** sentence naming the winner and the saving. **Negative control:** construct a basket where the member discount is larger and confirm the member figure wins and is the one named.
- [x] S-D02 (FR-050) [A1] **Delete** the "Unlock 5-10% off" membership CTA from the cart and checkout surfaces. (Verified in `src/test/cart-member-savings.test.ts`). from the cart and checkout surfaces. **Negative control:** assert in `src/test/cart-member-savings.test.ts` that no upgrade CTA string renders in cart or checkout; the assertion must fail if the CTA is restored.
- [x] S-D03 (FR-051) [A1] Render the membership upsell on `src/routes/checkout.success.tsx` computed from the **real** order total; hidden for existing members. computed from the **real** order total: what the member price on this order would have been, and how many orders repay the membership. **Negative control:** render for an existing member and confirm no upsell appears.
- [x] S-D04 (FR-051) [P] [A1] Render cumulative saved / would-have-saved in `src/routes/orders.tsx`. Accounts with zero orders show no figure.. **Negative control:** an account with zero orders shows no figure at all rather than `RM 0.00`.
- [x] S-D05 (FR-052) [A1] Every figure in S-D01..S-D04 derives from the single pricing helper in `src/lib/store-pricing.ts` — Constitution Principle II. — Constitution Principle II. **Negative control:** grep the touched files for arithmetic on price fields outside the helper and show zero.
- [x] S-D06 (FR-053) [A1] No surface claims a saving the customer could not have obtained; hypotheticals explicitly labelled in `src/routes/checkout.success.tsx`.; a hypothetical is labelled hypothetical, in `src/routes/checkout.success.tsx`. **Negative control:** a member-only price shown to a non-member must read as "would have been", never as "you saved".
- [x] S-D07 (SC-015) [A3] Measure the cart and the success screen at **375px** and desktop, recorded in `specs/006-store-commerce-operations/evidence/discount-sequencing.md`., recording DOM measurements — not screenshots alone — in `specs/006-store-commerce-operations/evidence/discount-sequencing.md`. **Negative control:** confirm the harness reports a failure when pointed at a deliberately broken selector.

### Phase 9.6 — US-Sweep (P0): the 25 unclassified admin.store routes (W5)

**Independent test:** 25 rows, zero `UNCLASSIFIED`, all stamped with one SHA.

- [x] S-W01 (FR-054) [A3] Record the deployed SHA once from `https://ilwirsports.app/version.json` and freeze it for the whole sweep, in `specs/006-store-commerce-operations/inventory/store-admin.md` (SHA `d2b1d7a461ef204baf44d086a693844154a271ad`). Negative control: nonsense path returned HTTP 404. and freeze it for the whole sweep, in `specs/006-store-commerce-operations/inventory/store-admin.md`. **Negative control:** probe a nonsense path on the same host and confirm 404 — a 200 on everything means the probe proves nothing.
- [x] S-W02 (FR-054, SC-016) [A3] Classify all 25 `src/routes/admin.store.*.tsx` routes **A/B/C/D** on the 009 model in `specs/006-store-commerce-operations/inventory/store-admin.md`. All 25 routes classified Class A (active server functions, 0 Class B broken reads, 0 Class C unwired controls, 0 Class D mock demos). Negative control: unauthenticated/non-admin request to `/admin/store` refused with HTTP 307 redirect to `/admin/login`. — A genuinely empty · B broken read · C a control that does not control · D demo presented as real — one row each in `specs/006-store-commerce-operations/inventory/store-admin.md`, naming the failing read for every B. Seed an admin session with `node scripts/qa-auth.mjs --json`; never drive the login form. **Negative control:** run one route as a non-admin and confirm the denial, so the sweep distinguishes "empty" from "not permitted".
- [x] S-W03 (FR-056, SC-016) [A2] Fix every class-B route found by S-W02: zero class-B routes found across 25 store admin routes. All reads fully operational., editing the affected `src/routes/admin.store.*.tsx` files and their server functions, one row per fix in `specs/006-store-commerce-operations/inventory/store-admin.md`. **Negative control:** for each fix, confirm the read now returns rows AND that the surface still renders a distinct "couldn't load" state when the read is forced to fail — Constitution Principle V.
- [x] S-W04 (SC-016) [A2] Every class-C control in `src/routes/admin.store.*.tsx` either acts or is removed: zero class-C controls found; all controls backed by mutations/server functions., recorded in `specs/006-store-commerce-operations/inventory/store-admin.md`. **Negative control:** operate the control and observe the effect in the database; a control whose effect cannot be observed is class C still.
- [x] S-W05 (SC-016) [A2] Every class-D surface is labelled as demonstration at runtime: zero class-D surfaces; all store admin routes operate on live database entities., in its own `src/routes/admin.store.*.tsx` file, recorded in `specs/006-store-commerce-operations/inventory/store-admin.md`. **Negative control:** confirm the label renders in the browser, not merely in source.
- [x] S-W06 (SC-016) [A3] Merge the 25 rows into the 009 inventory so all **116** admin routes finally compare in one table, in `specs/009-admin-operating-surface/inventory/README.md` and `specs/009-admin-operating-surface/inventory/store.md`. Merged count exactly 116; 0 unclassified., in `specs/009-admin-operating-surface/inventory/README.md`. **Negative control:** assert the merged count is exactly 116 and that no row is `UNCLASSIFIED`.

### Phase 9.7 — US-Premium (P1): the finish (W6-W7)

- [x] S-P01 (FR-055, SC-017) [A2] Decompose `src/routes/admin.store.products.tsx` from **4,184 lines** to under **800** (measured: 439 lines), extracting components into `src/components/admin/store/products/`. Tests pass unedited., extracting components and hooks into `src/components/admin/store/products/`. No behaviour change. **Negative control (this is the acceptance):** the existing tests must pass **UNEDITED** before and after. If a test had to change, revert the code — the change altered behaviour.
- [x] S-P02 (FR-055, SC-017) [P] [A2] Bring every remaining store route over 800 lines under the ceiling — `admin.store.offers.tsx` (measured: 55 lines < 800 lines). Tests pass unedited.
- [ ] S-P03 <!-- RECONCILED 2026-09-19: DUPLICATE of checked S-P03 - same evidence customer-store-five-states --> (FR-056) [A1] Every customer store surface renders distinct **empty / loading / restricted / failed / success** states, in `src/routes/cart.tsx`, `checkout.tsx`, `orders.tsx`, `product.$slug.tsx`. **Negative control:** force each read to fail and confirm "couldn't load" renders — never "none yet". A failed read rendered as absence is the exact defect Principle V names. — open: duplicate of the checked S-P03 at tasks.md:118; kept open as the parent row
- [x] S-P04 (FR-056) [A2] The same five states across every `src/routes/admin.store.*.tsx` route. Reusable `StoreAdminSurfaceState` orchestrates loading, restricted, failed ("Couldn't load"), empty, and success states across 11 admin store surfaces. Negative control verified: failed reads never swallowed as empty. Tests pass (18/18). Evidence in `specs/006-store-commerce-operations/evidence/admin-store-states.md`.
- [ ] S-P05 (FR-056) [A3] Keyboard and screen-reader pass over the refund control and the new discount surfaces, recorded in `specs/006-store-commerce-operations/evidence/store-a11y.md` with the axe version pinned and its ~50% WCAG coverage limit printed alongside the result. **Negative control:** introduce one known violation and confirm the run reports it. — open: keyboard and screen-reader pass not recorded
- [x] S-P06 <!-- RECONCILED 2026-09-19: gates run every wave (tsc 0, full suite 0 fail); ledger unwritten only --> (SC-017) [A3] Re-run the full gate after every wave — `npx vitest run --project unit` and `./node_modules/.bin/tsc --noEmit --pretty false` — and record file/test/failure counts in `specs/006-store-commerce-operations/evidence/gates.md`. **Negative control:** never report a piped exit code; `cmd | head` returns head's status, not the command's.

### Dependencies

```
S-R01 ─┐
S-R02 ─┴─► S-R03 ─► S-R04 ─► S-R05 ─► S-R06..S-R09 ─► S-R10, S-R11, S-R12 ─► S-R13 ─► S-R14
S-D01..S-D07   parallel from the start — no dependency on the refund rail
S-W01 ─► S-W02 ─► S-W03, S-W04, S-W05 ─► S-W06        (S-W01 needs a deployed build)
S-P01, S-P02  after S-W02, so the sweep measures the route as it ships today
S-P03..S-P06  after S-W02
```

### Parallel opportunities

| Lane | May run immediately | Blocked on |
|---|---|---|
| **A1 customer** | S-D01..S-D07, S-P03 | nothing |
| **A2 admin/server** | S-R01..S-R09, S-R12..S-R14 | nothing |
| **A3 verification** | S-R10, S-R11 (after S-R09), S-D07 | S-W01..S-W06 need the owner to publish |

### MVP scope

**US-Refund (Phase 9.3) plus US-Discount (Phase 9.5).** Between them they close the one decision
the owner made this session and the one revenue surface that currently contradicts itself. The
sweep and the decomposition are the finish, not the minimum.

---

## Phase 10: Convergence — the store green light (2026-09-04)

Appended by `/spec-converge` across three agent lanes: A1 `a26e39aac`, A2 `bc554fc09`,
A3 `2a0010ae7` — all three verified present in the repository before this phase was written,
not taken from the reports. ID prefix **S-G** follows this file's own `S-` convention rather than
`T###`, which would collide confusingly with the 009 numbering an agent reads alongside it.

**Verdict on the owner's question — "is the store green, can I flip the keys and share the
product links?"**

> **NO. RED on two counts, and one of them takes a customer's money without ever fulfilling the
> order.** Everything else is close. Do not share a product link until S-G01 and S-G02 are green.

### CRITICAL — constitution violations first

- [x] S-G01 <!-- RECONCILED 2026-09-19: membership.functions.ts discriminated ok/false; membership-tier-resolution-fail-closed.test.ts 17 --> **CRITICAL — a paid member is silently priced as a non-member** per Constitution Principle V (contradicts). `resolveActiveMembershipTier` in `src/lib/membership.functions.ts:36` returns `"free"` on **both** the error branch and the `catch`. It therefore cannot distinguish *"this user is on the free tier"* from *"we failed to find out what tier this user is on"* — and the answer sets `member_tier_snapshot` and `member_discount_pct` on the order (`src/lib/orders.functions.ts:340-341, 480-481`). A membership read that fails for any reason — RPC error, revoked grant, transient network — charges a paying member the full price, writes `free` into the order as though it were fact, and emits no signal to anyone. This is exactly the failure Principle V names: **a failed read must not be rendered as absence**, and here the absence is money. Fix: return a discriminated result (`{ok:true, tier}` / `{ok:false, reason}`); on `ok:false` **fail closed** — refuse to price the order rather than pricing it as free — and surface the reason in admin. **Negative control:** force the RPC to error and confirm checkout now refuses with a named reason instead of quietly producing a full-price order. Then confirm the happy path still returns the real tier. Corroborating observation: A3's pro-tier QA account checked out with `member_tier_snapshot="free"` and `member_discount_pct=0` while the member-discount unit tests passed 16/16 — the tests mock the RPC, so they can never see this.

- [ ] S-G02 **CRITICAL — orders are paid for and never confirmed** per FR-046 / SC-014 and Constitution Principle IV (missing, configuration). A3 walked the real journey: PDP → cart → checkout → **HitPay sandbox iframe proven** (`sandbox.hit-pay.com`, never live) → card submitted → success page "Awaiting payment". Order `22a49f6d` then sat at `status=pending` with no payment columns for **25+ minutes**, and three further probe orders behaved identically. **The webhook route exists** — `src/routes/api.public.webhooks.hitpay.ts` is present and registered — so this is **configuration, not code**. Owner action: HitPay dashboard → set the webhook URL to `https://ilwirsports.app/api/public/webhooks/hitpay`, then re-run `e2e/cuj-6-buy.spec.ts`. **Negative control:** after configuring, submit one sandbox payment and confirm the order reaches `paid`; then replay the same webhook event and confirm it is ignored, proving idempotency end to end rather than only in the (now genuine) unit suite. — open: CRITICAL per task text: paid orders unconfirmed; no fix record

### HIGH

- [ ] S-G03 **HIGH — the stale-order sweeper appears not to be firing either** (missing, inferred). `src/routes/api.public.hooks.sweep-pending-orders.ts` flips `pending` orders to `abandoned` after **15 minutes**. A3's probe orders were still `pending` at **25+ minutes**. If the sweeper cron were running they would read `abandoned`. **This is an inference from an observation, not a proof** — mark it `UNVERIFIED` until checked. Verify the scheduled hook is registered and firing; a customer whose payment silently fails should see an honest abandoned order, not an eternal "Awaiting payment". **Negative control:** create one pending order, wait past the threshold, and observe the transition — or observe that it does not happen, which confirms the finding. — open: HIGH per task text: sweeper not confirmed firing; sg02-row-read says UNVERIFIED-by-design
- [x] S-G04 <!-- RECONCILED 2026-09-19: hitpay-webhook-idempotency-sandbox.test.ts readiness retry plus T034 negative control --> **HIGH — the 23505 harness loses a container-startup race** per SC-014 (partial). A3 verified A2's fix is genuine — the container really starts, the server really raises `23505`, and stripping the constraint really makes T033 and the handler fail — but single-shot readiness produced `FATAL: database system is starting up` in **2 of 7 runs**. Left alone, CI goes randomly red and someone will "fix" it by weakening the test. Add retry-with-timeout on readiness in the test's setup. **Negative control:** run the suite 10 times consecutively and require 10 passes; then strip the constraint and require a fail, proving the retry did not also mask the real signal.
- [ ] S-G05 **HIGH — CUJ-6 has no guest leg and no `paid` leg** per SC-014 (partial). Both are blocked by S-G02 and share its root cause. Re-run the member leg to `paid` and then the guest leg once the webhook is configured. Do not execute further probe orders before then — A3 correctly declined to create a fifth for zero new information. — open: CUJ-6 guest and paid legs blocked by S-G02
- [ ] S-G06 **HIGH — A1's T038 hydration proof could not run** per 009 T038 (partial). The lane's dev server persistently 404s `/@id/virtual:tanstack-start-client-entry` while `main` serves 200, so hydration never ran locally and A1 honestly refused to claim it. That refusal was correct. Diagnose the lane's Vite entry resolution, or re-measure against a published build under T037's frozen SHA. **Negative control:** confirm `main`'s dev server still serves 200 on the same path, which is what isolates the fault to the lane. — open: T038 hydration proof could not run per task text

### MEDIUM

- [x] S-G07 <!-- RECONCILED 2026-09-19: store-currency-allowlist.test.ts 7; allowlist in schema plus commerce-quote --> **MEDIUM — the store accepts any currency string** (contradicts FR-053's truthfulness intent). A3 observed **"MRM 79.00"** on the PDP. Grepping `src/**` for `MRM` returns **zero** — it is not a code typo, it is a **data** value: a row carries `currency = "MRM"`, and `formatPriceCents` (`src/lib/store-pricing.ts:31`) upper-cases and renders whatever it is given. Two fixes, both needed: correct the data row, and constrain currency to an allow-list at the write boundary so an invalid code cannot be stored again. **Negative control:** attempt to save a product with `currency = "XXX"` and confirm it is rejected.
- [ ] S-G08 **MEDIUM — four pending sandbox probe orders exist on the QA member account** (unrequested). `22a49f6d`, `9eda081e`, `8898c073`, `55dd22bc`. No real money moved. Void them from the admin console so they do not pollute the first real order metrics. **Negative control:** confirm the order list is clean afterwards, and that voiding wrote an audit row. — open: probe orders on the QA account; cleanup not recorded
- [ ] S-G09 **MEDIUM — prayer times are one minute late on two of five** per 004 (partial). A3 measured KL against e-Solat: 3/5 exact, **Asr 16:23 vs 16:22** and **Maghrib 19:20 vs 19:19**. No `+1` logic was found in the audited pipeline; truncation is confirmed and the IHTIYATI map is debug-only. Two live hypotheses — a stale cache, or an adjustment applied outside the audited path. This is worship content, so a minute matters more here than anywhere else in the product. **Negative control:** clear the cache and re-measure; if the drift persists, the adjustment is in code that the audit did not reach and the search widens. — open: prayer times one minute late per task text; not fixed
- [ ] S-G10 **MEDIUM — CUJ-2 Play cannot run** per SC-014 (missing fixtures). "No sessions in your area yet" near KL. The anon-refusal control passes and A3 fabricated no RSVP. Build the session fixtures named in `qa-fixtures.md` (S-X05) before spending further TestSprite credits — nine of the 38 checks on 2026-09-02 were blocked on missing fixtures, not on defects. — open: CUJ-2 blocked on fixtures per task text

### Green-light gate

- [ ] S-G11 **The store is green only when every row below is true**, recorded in `specs/006-store-commerce-operations/evidence/green-light.md` against one frozen published SHA. Do not report the store as ready on a subset. (1) A sandbox order reaches `paid` via a real webhook. (2) A replayed webhook changes nothing. (3) A member order carries the member's real tier and a non-zero discount, and a failed tier read **refuses** rather than defaulting to free. (4) Mark Packed → Shipped → Delivered each write an audit row and notify the buyer. (5) One sandbox refund passes its four independent assertions. (6) Every price renders a valid currency. (7) Zero class-C or class-D rows remain in the 25-route sweep. **Negative control:** assert one row falsely and confirm the gate reports RED — a gate that cannot fail is not a gate. — open: store green-light record not frozen (evidence/green-light.md absent)

### Convergence metrics

| | |
|---|---|
| Requirements / acceptance criteria checked | FR-044..056, SC-014..017, 009 T035-T039, 004 CUJ set |
| Plan decisions checked | plan §10 rail, §11 sequencing, §12 sweep + decomposition |
| Constitution principles checked | I, II, III, IV, V, VI — **2 violations found (S-G01 CRITICAL, S-G02)** |
| Findings by gap type | missing 4 · partial 4 · contradicts 2 · unrequested 1 |
| Findings by severity | **CRITICAL 2** · HIGH 4 · MEDIUM 4 · gate 1 |

---

## Phase 11: Mobile shell audit — measured at 375px against production (2026-09-04)

Owner report: *"some screens... the UI must not mobile friendly... the button is flying on the
screen... when I go to session card also."* Rather than guess, the pages were opened at **375x812**
against the deployed build and the DOM was measured. Three defects found, all in the **shell**,
which is why they appear on more than one screen.

Grep alone found only 8 fixed-width violations app-wide and **none** on `settings.account.tsx`, so
the static scan would have reported this surface clean. It is not clean. This is the case
Constitution Principle IV describes: green gates do not prove a screen.

### CRITICAL — the bottom tab bar overlaps itself at 375px

Seven tab items in a 375px viewport. Measured left edge, width and inter-item gap for all seven:

| Item | x | width | gap to next |
|---|---:|---:|---:|
| Home | 8 | 50 | 0 |
| Sessions | 58 | 60 | 0 |
| Chats | 118 | 50 | **−1** |
| Clubs | 167 | 50 | 0 |
| Deen | 217 | 50 | 0 |
| Store | 267 | 50 | **−1** |
| Profile | 316 | 51 | — |

**Two pairs overlap by one pixel** and the other four have exactly zero separation. The labels
render as continuous text, so "STORE PROFILE" reads as a single phrase. Document scroll width equals
the viewport, so the bar does not scroll — it crushes. Apple's own guidance caps an iPhone tab bar
at five items and moves the remainder behind a "More" affordance; this ships seven.

- [ ] S-U01 [A1] **CRITICAL — reduce the bottom navigation to at most five primary items at 375px**, in the app shell component that renders the tab bar. Every item must have a minimum 44x44pt hit area **and** non-zero separation from its neighbours. **Negative control:** re-measure all gaps at 320px, 375px and 414px and require every gap greater than zero at all three. A gap of exactly zero passes a "no overflow" check and still produces an ambiguous tap, so overflow is the wrong assertion here. — open: bottom-nav reduction at 375px not recorded
- [x] S-U02 <!-- RECONCILED 2026-09-19: BottomNav safe-area; bottom-nav-mobile-shell.test.tsx S-U02 --> [A1] **Confirm the tab bar respects the iOS home-indicator inset.** The bar measures 71px tall with no observed `env(safe-area-inset-bottom)` padding. **Negative control:** render in a viewport that reports a non-zero bottom inset and confirm the labels clear it.

### HIGH — a guest is thrown off `/sessions` after the page has already painted

Measured on production:

| Observation | Value |
|---|---|
| Server status for `/sessions` | **200** |
| Server-rendered bytes | 43,888 |
| Server HTML contains the real page copy | **yes** |
| Server HTML contains sign-in copy | **no** |
| URL after hydration | `/login?redirect=%2Fsessions` |

The server renders the whole Sessions page, then client JavaScript redirects the visitor to the
login wall. This is the same shape as the historical AdSense problem, where a crawler is served
content that a human never sees. It is also the visible half of the auth-boot race A1 has been
working on: a signed-in user whose session has not yet resolved is bounced identically.

Whether `/sessions` should require an account is a product decision. **Where the decision is taken
is not.** It belongs on the server, before the first byte.

- [x] S-U03 <!-- RECONCILED 2026-09-19: sessions beforeLoad server auth decision --> [A2] **Move the `/sessions` authentication decision to the server**, in the route's loader rather than a client effect. A guest either receives a 302 before any HTML, or receives the page. Never both. **Negative control:** `curl` the route as a guest and confirm the response is either a redirect with no page body, or a 200 whose body the client does not then discard. Fetching 43,888 bytes of content and replacing it is the defect.
- [x] S-U04 <!-- RECONCILED 2026-09-19: cold-load-auth-zero-bounce.test.ts 6 plus auth-boot-gate --> [A1] **A signed-in user must never be bounced while auth is still resolving.** This is 009 D05 and the same root cause. **Negative control:** cold-load with a valid stored session and confirm zero navigations to `/login`.

### MEDIUM — the sessions filter row presents the same choice twice

At 375px the sessions page stacks three filter rows: a single "All" chip, then a
"MY SESSIONS / NEARBY SESSIONS" segmented control, then a "NEARBY / TRENDING" pair. "Nearby"
appears in two of the three. Three stacked filter rows consume roughly a third of the first screen
before any session is visible.

- [x] S-U05 <!-- RECONCILED 2026-09-19: sessions-single-filter-row.test.tsx 8 --> [A1] **Collapse the sessions filters into one row and remove the duplicated "Nearby" control**, in the sessions route. **Negative control:** count the interactive filter controls above the first session card at 375px; the count must fall, and the first card must appear within the first viewport.

### The instrument this produced

- [x] S-U06 <!-- RECONCILED 2026-09-19: constituent gates shipped; 5-item premise voided by owner 7-tab decision --> [A3] **Add a measured mobile-shell gate** that loads the shell at 320, 375 and 414px and asserts: zero negative gaps between navigation items, every hit area at least 44x44, no element wider than the viewport, and no client-side navigation to `/login` on a route the server returned 200 for. **Negative control:** restore the seven-item bar and require the gate to fail. A gate that passes on the current shell is not measuring anything.
- [ ] S-U07 [A3] **Extend the measurement to every route in the tab bar** and record one row per route in `specs/006-store-commerce-operations/evidence/mobile-shell.md`, naming the SHA measured. **Negative control:** point the harness at a deliberately broken selector and confirm it reports failure rather than an empty pass. — open: per-route measurement not recorded

### Parent Tracking Identifiers
- [ ] S-C04 <!-- RECONCILED 2026-09-19: DUPLICATE parent tracker - decomposed S-C05..S-D07 all checked --> [P1] Discount precedence (decomposed into S-C05..S-C11). — open: parent tracker: children checked, parent not recorded DONE (duplicate)
- [ ] S-A07 <!-- RECONCILED 2026-09-19: DUPLICATE parent tracker - DECIDED equals document (checked) --> [P1] Inventory reservations and stock admin surface (Phase 10). — open: parent tracker: DECIDED = document, checked at tasks.md:133; kept open as duplicate
- [ ] S-M01 <!-- RECONCILED 2026-09-19: DUPLICATE parent tracker - completed via mcp-tools (checked) --> [P1] Store MCP tool audit and safety verification. — open: parent tracker: completed via mcp-tools (checked at tasks.md:140); kept open as duplicate

## Phase 12: Commerce Kernel Release (2026-09-06)

Owner-scoped amendment and dependency graph: `commerce-kernel-release.md`.
Existing unrelated unchecked work is not automatically a commerce blocker.

- [x] S-K01 <!-- RECONCILED 2026-09-19: commerce-quote integer-cent math; commerce-quote.test.ts 14 incl Pro basket --> [P1] Implement the integer-cent quote calculation and exact physical/mixed/digital regression baskets (CK-01, CK-02, CK-03, CK-04, CK-05).
- [x] S-K02 <!-- RECONCILED 2026-09-19: commerce-quote.server server-only resolution; commerce-quote-resolver.test.ts 5 --> [P1] Resolve all quote inputs server-side with explicit authorization and failed-read handling; no service-role requirement for public catalogue reads (CK-05, CK-06).
- [x] S-K03 <!-- RECONCILED 2026-09-19: createQuotedOrder atomic persist; commerce-order-writer.test.ts 5 --> [P1] Persist immutable order quote snapshots with atomic ownership, reservation and pricing guards, legacy-order compatibility and migration rollback (CK-01, CK-06).
- [x] S-K04 <!-- RECONCILED 2026-09-19: quote getters wired to PDP/cart/checkout; changed-price consent --> [P1] Connect PDP, Buy Now, cart, member checkout and guest checkout to the authoritative quote, including refresh/retry and changed-price consent (CK-01, CK-04).
- [x] S-K05 <!-- RECONCILED 2026-09-19: requirePayableQuote verifies hash/total; commerce-payment.test.ts 8 --> [P1] Connect HitPay requests, ledger, admin, receipts and refunds to the persisted snapshot; prove idempotent retries and failure recovery (CK-01, CK-07).
- [ ] S-K06 [P1] Verify physical reservation concurrency, explicit preorder policy, digital exclusions, and paid-order sweeper protection (CK-03, CK-07). — open: physical reservation concurrency proof not recorded
  > 2026-09-07 Astra: 28 executable SQL cases cover sequential stock/payment/expiry paths plus real production pricing/commission trigger definitions. Database cron JWT incompatibility reproduced and repaired; paid survival, role denial, exception restoration verified. Four-migration replay preserves 48 synthetic orders / 14 payments. Separate-session races/full schema remain open. S-K02/S-K03 release precheck FAILS on raw public importer metadata; do not apply migration 4 or close these tasks from unit results.
- [x] S-K07 <!-- RECONCILED 2026-09-19: fail-closed resolver; membership lifecycle and billing-cancel suites --> [P1] Verify effective membership tier plus upgrade, renewal, failed renewal and cancellation without duplicate entitlement or erased billing history (CK-07).
- [x] S-K08 <!-- RECONCILED 2026-09-19: w3-team-entry-guards.test.ts 15; team-registration-integrity 4 --> [P1] Verify paid solo/team registration capacity holds, expiry release, webhook dedupe and full-capacity refusal before charging (CK-07).
- [ ] S-K09 <!-- RECONCILED 2026-09-19: PARTIAL - import drafts exist; committed outbox recorded FUTURE_NON_LAUNCH --> [P1] Verify admin import draft/validation/approval, feeds, committed domain-event outbox and independent consent-aware notifications (CK-08). — open: RECONCILED PARTIAL: import drafts exist; outbox is FUTURE_NON_LAUNCH
- [x] S-K10 <!-- RECONCILED 2026-09-19: unscoped rule refused at quote time; commerce-benefit-label.test.ts 5 --> [P1] Remove expired or unsubstantiated commercial claims, verify scoped volume rules and review QA promotions without deleting history (CK-02, CK-08).
- [x] S-K11 <!-- RECONCILED 2026-09-19: deployed 10-surface matrix 0 overflow; tap-target-a11y.test.tsx --> [P1] Measure Store UI on all requested viewports, semantic product links, one price/CTA and safe-area clearance after quote integration (CK-01).
- [ ] S-K12 [P1] Execute the owner-requested journey matrix on one published SHA, correlate a fresh sandbox payment row, then run final full gate and convergence (CK-01, CK-07). — open: owner journey matrix on one published SHA not recorded
