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

- [ ] S-A01 [P0] Reproduce and fix Mark Packed in `src/routes/admin.orders.$id.tsx` / `updateOrderStatus` in `src/lib/admin.functions.ts` — reported "Something went wrong" twice on a PAID order 2026-09-02. Capture the server error **before** changing code; a UI-only fix is not acceptable if the mutation is failing.
  > **Do not close this because `20260820000000` is now applied.** That migration adds the
  > `refund_requested` enum value and the `order_notes` table. Mark Packed was observed failing on a
  > build where both already existed, so the DDL was never the whole explanation. The failure can
  > still live in `updateOrderStatus`, in RLS on the update, in audit logging, in notification
  > dispatch, or in the UI error path — the captured server error decides which. Use a safe test
  > order, never a real customer order.
- [ ] S-A02 [P0] Prove the whole `paid -> packed -> shipped -> delivered` chain end to end after S-A01, including the `store_audit_log` row and the customer notification per status, in `src/lib/admin.functions.ts`.
- [ ] S-X01 [P0] Verify what is deployed before every TestSprite run and record it alongside the result.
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
- [ ] S-C12r [P0] [Agent1] **Runtime proof for S-C12.** Seed one eligible `amount` code and one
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
- [ ] S-C13r [P0] [Agent1] **Runtime proof for S-C13.** With a first-purchase account, confirm the
  quoted total on the payment step equals `orders.total_cents`, and that the welcome row appears
  with the correct percentage. Then confirm a second order for the same account shows **no**
  welcome discount — the once-per-user guard.

## Phase 1 — Customer journeys (Agent 1)

- [ ] S-C01 [P0] [Agent1] Walk guest checkout end to end in the connected browser against the deployed SHA, HitPay **sandbox** only, and record each step in `specs/006-store-commerce-operations/evidence/guest-checkout.md`. Do not complete a real paid order.
- [ ] S-C02 [P0] [Agent1] Prove the reservation lifecycle for one safe guest sandbox order. **There is no `stock_reservations` table** — the model is `product_variants.reserved` plus `orders.reservation_expires_at` / `orders.reservation_released` (spec §4.1). Record the before/after value of every column named. All six steps are required; a partial pass is `partial`, not `proven`:
  - [ ] S-C02a Null-owner guest path is accepted — `reserve_order_stock` does not raise `ORDER_NOT_FOUND` for an order with `user_id IS NULL`. This is the exact failure the guest-fix migration addresses, so it is the one step with a known prior defect.
  - [ ] S-C02b The correct variant's `product_variants.reserved` increases by exactly the ordered quantity, and no other variant moves.
  - [ ] S-C02c `orders.reservation_expires_at` is set to a future timestamp on that order.
  - [ ] S-C02d A retry of `reserve_order_stock` for the same order does **not** double-reserve — `reserved` is unchanged after the second call.
  - [ ] S-C02e `pending -> paid` consumes the hold: `stock` decreases and `reserved` decreases by the same quantity. HitPay **sandbox** only; no real payment.
  - [ ] S-C02f Cancellation, abandonment and TTL expiry each release the hold **exactly once** — `reserved` returns to its starting value and `orders.reservation_released` flips, with no double-release on a repeated trigger.
- [ ] S-C03 [P0] [Agent1] Walk signed-in member checkout the same way; record in `evidence/member-checkout.md`.
- [ ] S-C04 [P1] [Agent1] Resolve the contradictory discount messaging in `src/lib/cart.functions.ts` and the cart UI: first-purchase welcome 10% renders beside "Unlock 5-10% off · upgrade". Needs owner decision §6.2 before the copy is finalized; the audit of where each string renders does not.
- [ ] S-C05 [P1] [Agent1] Prove the wishlist heart toggles and persists across reload in `src/routes/product.$slug.tsx` and `toggleWishlist`. TestSprite reported it never filling; that report is unconfirmed and may be a false negative.
- [ ] S-C06 [P1] [Agent1] Prove cart quantity +/- and remove update totals and survive reload in `src/routes/cart.tsx`.
- [ ] S-C07 [P1] [Agent1] Prove PDP variant and size selection drives the cart line actually added, in `src/routes/product.$slug.tsx`.
- [ ] S-C08 [P1] [Agent1] Audit `/orders` order history and tracking display for a member with at least one real order.
- [ ] S-C09 [P2] [Agent1] Mobile (375px), RTL and keyboard/a11y pass over every customer Store route; record DOM measurements, not screenshots alone.
- [ ] S-C10 [P2] [Agent1] Empty, loading, restricted, failed and success states for each customer Store route.
- [ ] S-C11 [P1] [Agent1] Route errors are still serialized into the SSR payload even when they are no longer rendered. `654d50d2f` stopped `/wishlist/manage` from *displaying* the zod issue array — verified live, `invalid_type` absent from the rendered DOM — but the page source still carries `$R[13]=new Error("[ { \"code\": \"invalid_type\" ... } ]")` in TanStack's hydration script. Audit which routes serialize error text and sanitize at the boundary rather than per-route.
  > **Do not close this as harmless.** The rendered fix is not the fix. The observation that this
  > particular message is low-sensitivity is an argument about one payload, not about the
  > mechanism: the same path serializes a loader or database error into the page source for every
  > visitor and crawler, on any route, with no rendering involved. Closing requires a scoped
  > serialization fix plus proof that a deliberately-triggered loader error no longer appears in
  > the delivered HTML — with a control showing the probe would have caught it before the fix.

## Phase 2 — Admin operations (Agent 2)

- [ ] S-A03 [P0] [Agent2] Prove payment review and DuitNow manual confirm write to `payments` and `orders` and notify the customer, in `updatePaymentStatus` / `approveManualPayment`.
- [ ] S-A04 [P1] [Agent2] Prove shipping assignment and tracking number reach `orders` and the customer notification carries the tracking value, in `assignOrderShipping`.
- [ ] S-A05 [P1] [Agent2] Prove cancel and refund-request transitions, including audit rows, in `cancelOrder`.
- [ ] S-A06 [P1] [Agent2] Prove internal notes save and that a customer cannot read an internal note, in `addOrderNote` — this is an RLS assertion, not a UI assertion.
- [ ] S-A07 [P1] [Agent2] There is no admin surface for reservations, expiry or low-stock. Decide whether to build one or document its absence; today the reservation system is invisible to the operator.
- [ ] S-A08 [P1] [Agent2] Product lifecycle: draft, media, variant, collection, explicit publish and rollback in `admin.store.products` / `admin.store.versions`, each with its audit row.
- [ ] S-A09 [P2] [Agent2] Audit the remaining admin tabs — Collections, Homepage, Offers, Boosts, Preview, Analytics, Brain, Audit, Settings — one row each in the §5.2 matrix.
- [ ] S-A10 [P2] [Agent2] Mobile-first pass on `admin.orders` then `admin.store.products` (4,140 lines). This is the only red row inherited from `store-completion`.

## Phase 3 — MCP (Agent 2)

- [x] S-M01 [P0] [Agent2] Inventory all 25 store MCP tools in `src/lib/mcp/tools/` against the §5.3 contract, one row per tool. **Registration is proven the way the season-close 404 was found — by confirming the tool is reachable, not by reading its definition.** (Completed in `specs/006-store-commerce-operations/mcp-tools.md` & `src/test/all-mcp-tools-registered.test.ts`)
- [x] S-M02 [P0] [Agent2] Prove every read tool is genuinely read-only, with a negative control attempting a write through each. (Verified in `src/test/mcp-boundary-audit.test.ts`)
- [x] S-M03 [P0] [Agent2] Prove `publish-product-with-confirmation` and `attach-product-media-with-confirmation` actually require confirmation rather than merely being named for it. (Verified in `src/test/mcp-boundary-audit.test.ts`)
- [x] S-M04 [P1] [Agent2] Prove mutating tools write audit rows naming the actor and are idempotent on repeat invocation. (Verified in `src/test/mcp-boundary-audit.test.ts`)
- [x] S-M05 [P1] [Agent2] Prove no generic catalog-write tool and no service-role bypass is reachable by a non-staff user; extend `_store-catalog-guard.ts` coverage if a hole is found. (Verified in `src/test/mcp-boundary-audit.test.ts` & `src/test/mcp-store-catalog-guard.test.ts`)

## Phase 4 — Cross-cutting

- [ ] S-X02 [P1] Webhook proof in sandbox: a duplicate HitPay event must not double-apply, observed against the deployed build, not only in `hitpay-idempotency.test.ts`.
- [ ] S-X03 [P1] Email delivery remains UNVERIFIED. Prove one real send end to end or keep it marked unverified — DNS records are not delivery proof.
- [ ] S-X06 [P1] Repo-wide route mount guard shipped (src/test/all-routes-mounted.test.ts): 381 route files audited, zero unmounted beyond the season-close hook already fixed. Extend the same idea to the MCP tool registry — that is S-M01.
- [ ] S-X05 [P0] Build the QA fixtures specified in `qa-fixtures.md` before any further TestSprite spend. Nine of the 38 checks on 2026-09-02 were blocked on missing fixtures, not on product behaviour, so a rerun without them mostly re-measures absent data at credit cost. Owner creates the accounts and promo codes (credential-bearing); agents seed the product and orders additively behind the `qa-` / `QA-` markers, recording every inserted id for teardown. No production catalog data is created, renamed or mutated.
- [ ] S-X04 [P2] Targeted TestSprite reruns only — payment, promo, physical shipping, admin orders — after S-X05 and after a human has walked the journey. Never the broad suite. Record credit spend, and report reproduced defects separately from false positives. The 2026-09-02 baseline was 25 passed / 4 failed / 9 blocked; two failures were real (S-C12, S-C13), the DuitNow one expects an admin-gated optional rail that is off by default, and Web Vitals cannot be measured by this harness at all.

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
- [ ] S-C11b HIGH — Add a real-payload regression test (partial). All 14 cases in `src/test/ssr-error-sanitizer.test.ts` are hand-written synthetic HTML. Commit a captured production document as a fixture and assert against it, with a control that fails if the fixture stops containing the leak, so the suite cannot pass vacuously if the framework changes its serialization shape.
- [ ] S-C11c HIGH — Prove the sanitized payload still hydrates (missing). `unescapeJsString` re-escapes with `str.replace(/"/g, '\\"')` before `JSON.parse`, which mis-handles content that already contains an escaped quote; a malformed replacement inside the seroval payload yields a blank page at hydration. No test loads a sanitized document in a browser. Add one, with a control that a deliberately corrupted payload does fail.
- [ ] S-C11d MEDIUM — Bound the regex to hydration script blocks (partial). `sanitizeSsrHtml` rewrites `new Error("...")` anywhere in the document, including inside user-authored content such as a club or product description. Scope the replacement to the serialization script tags.
- [ ] S-C11e MEDIUM — Confirm ownership of `src/server.ts` (unrequested). The customer lane edited the global server entry, which is outside its declared file ownership and is a file the admin lane may also touch. Record the conflict before either branch merges.

## Phase 6 — Convergence round 2, 2026-09-03

Both lanes re-verified by the coordinator against the repository.

**Agent 1 (`17fec3338`) — the Phase 5 findings are genuinely closed.** Verified:
`ClubActionTiersView.tsx` renders real `role="group"` containers with accessible
names and is mounted at `clubs.$clubId.tsx:690`; `sanitizeSsrHtmlResponse` now
returns before any buffering for `status < 500`, and `/wishlist/manage` returns
**500**, so the actual leak is still sanitized — the streaming fix did not turn
the sanitizer into a no-op; a real production document is committed as a fixture. Full
suite in the coordinator shell: 512 files / 4,986 tests / 0 failures.

- [ ] S-C11f MEDIUM — Localize the new action-tier accessible names (partial). `ClubActionTiersView.tsx` hardcodes English `aria-label="Explore" / "Organize" / "Manage"` while the app ships 7 locales including Arabic RTL. Every other club section is labelled through a `titleKey`. A screen-reader user in any non-English locale hears English landmarks.
- [ ] S-C11g MEDIUM — Re-measure TTFB against a build that contains the change (contradicts). The lane cited 0.817s and 2.593s from `https://ilwirsports.app`, which serves `4733fd9e8` and does **not** contain the streaming fix. The fix is correct by inspection, but the cited measurement cannot evidence it. Re-measure locally or after deploy, with a before/after pair.
- [ ] S-M02a MEDIUM — Strengthen the read-only invariant beyond a source-string grep (partial). `mcp-boundary-audit.test.ts` proves read tools contain no `.insert(` / `.update(` / `.delete(` / `.upsert(` literal. That is blind to a write performed through `.rpc()`, raw SQL, or a helper. Coordinator check: only `get-my-account-contact-status` and `get-my-profile-summary` call an RPC and both call a getter, so there is **no live violation** — but the method cannot prove the invariant it claims. Add an allowlist of permitted RPCs and fail on any other.
- [ ] S-X07 MEDIUM — Require the skills-usage report from the admin lane too (process). Agent 1 returned one; Agent 2's report has none, so there is no way to tell which of its loadout was actually applied.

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

- [ ] S-R01 (FR-049) [A2] Verify HitPay **sandbox** credentials are present in the runtime env and readable by the server, without printing any value, in `src/lib/hitpay-mode.ts`. Report presence and mode only. **Negative control:** unset the variable and confirm the check fails closed with a named reason — never a silent no-op and never a fabricated success.
- [ ] S-R02 (FR-046) [A2] Create the idempotency ledger for refunds in a new migration under `supabase/migrations/`, keyed on the refund idempotency key with a unique constraint. **Negative control:** drop the unique constraint and confirm the duplicate-refund test in S-R06 then FAILS. A constraint test that passes without the constraint proves nothing.

### Phase 9.2 — Foundational: the rail seam (W1, blocks 9.3)

- [ ] S-R03 (FR-045) [A2] Create `src/lib/refund/rail.ts` defining the adapter interface exactly as `contracts/refund-rail.md` specifies: `refund(paymentRow, amount, idempotencyKey) -> { providerRef, amount }`, throwing on failure. The adapter performs **no** database writes and **no** notifications. **Negative control:** grep the file for `.insert(`, `.update(`, `notifyUsers` — all must be absent, and the grep must be shown returning zero on a file that exists.
- [ ] S-R04 (FR-045) [A2] Create `src/lib/refund/refund-order.ts` exporting `refundOrder({ orderId, amount?, idempotencyKey, reason? })`. It resolves the rail **from the order's own payment row** (never from a caller argument), checks the ledger, dispatches, persists the provider reference, then delegates the four effects to the existing code in `updatePaymentStatus` — which is **not rewritten**. **Negative control:** call with a rail argument and confirm it is ignored or rejected.
- [ ] S-R05 (FR-044) [A2] Gate `refundOrder` to admin server-side in `src/lib/refund/refund-order.ts`. **Negative control (required, this is the acceptance):** invoke as an authenticated non-admin and record the refusal and its Postgres or application error code. Record the denial text in `specs/006-store-commerce-operations/evidence/refund-denied-side.md`.

### Phase 9.3 — US-Refund (P0): an admin refunds a sandbox order (W2)

**Independent test:** an admin refunds one sandbox order; four separate assertions pass; a repeat with the same key moves no second amount.

- [ ] S-R06 (FR-045, FR-049) [A2] Implement the `hitpay-online` adapter in `src/lib/refund/adapters/hitpay-online.ts` against the HitPay Refund API, **sandbox base URL only**, supporting full and partial. **Negative control:** point it at a nonsense path and confirm it throws rather than reporting success.
- [ ] S-R07 (FR-045) [A2] Implement the `manual-duitnow` adapter in `src/lib/refund/adapters/manual-duitnow.ts` recording the operator's completed bank action; `providerRef` is the operator-entered bank reference. This is a **peer adapter**, not a fallback. **Negative control:** submit with an empty reference and confirm it is rejected, not stored as refunded.
- [ ] S-R08 (FR-045) [P] [A2] Leave `hitpay-terminal` as an unimplemented seam in `src/lib/refund/adapters/index.ts` — registered, throwing `not_implemented`. **Negative control:** confirm selecting it fails loudly rather than silently falling through to another rail.
- [ ] S-R09 (FR-044, FR-046) [A2] Wire the admin refund control in `src/routes/admin.orders.$id.tsx` to `refundOrder`, generating `refund:{orderId}:{attempt}`. **Negative control:** double-click the control and confirm one refund, one ledger row, one notification.
- [ ] S-R10 (SC-014) [A3] Execute one sandbox refund and assert the four effects **separately** in `specs/006-store-commerce-operations/evidence/refund-sandbox.md`: (1) stock restored under the existing paid/packed latch, (2) buyer notified in-app **and** by push, (3) `payments` carries the provider reference, (4) the commission reversal row exists. **Negative control:** assert a fifth thing that is false and confirm the harness reports it as a failure — a harness that cannot fail is not evidence.
- [ ] S-R11 (FR-046, SC-014) [A3] Replay the same idempotency key against `src/lib/refund/refund-order.ts`, recording in `specs/006-store-commerce-operations/evidence/refund-sandbox.md`, and and confirm `alreadyApplied` is true, the first result is returned, and **no second amount moved**. Record in the same evidence file. **Negative control:** replay with a *different* key and confirm a second refund is attempted, proving the ledger is what stopped the first replay.
- [ ] S-R12 (FR-047) [A2] A refund whose adapter returned no `providerRef` is recorded as `UNVERIFIED`, never `refunded`, in `src/lib/refund/refund-order.ts`. **Negative control:** stub the adapter to return an empty reference and confirm the status is not `refunded`.

### Phase 9.4 — US-Reconcile (P1): drift is visible, never auto-fixed (W3)

- [ ] S-R13 (FR-048) [A2] Build the reconciliation **read** in `src/lib/refund/reconcile.ts` comparing provider refund state to `payments`. It must contain no write path. **Negative control:** grep for `.insert(` / `.update(` / `.upsert(` and show zero on a file that exists.
- [ ] S-R14 (FR-048) [A2] Surface drift in `src/routes/admin.orders.tsx` as a distinct state — not an error, not silence. **Negative control:** seed one artificially divergent row and confirm it renders as drift; remove it and confirm the surface returns to clean.

### Phase 9.5 — US-Discount (P0): sequence, do not compete (W4, parallel with 9.1-9.4)

**Independent test:** the cart shows exactly one discount line and no upgrade CTA; the success screen shows the member comparison from the real order total.

- [ ] S-D01 (FR-050) [A1] In `src/components/store/Cart.tsx` and `src/components/store/Checkout.tsx`, apply `max(welcome, member)` and render **exactly one** sentence naming the winner and the saving. **Negative control:** construct a basket where the member discount is larger and confirm the member figure wins and is the one named.
- [ ] S-D02 (FR-050) [A1] **Delete** the "Unlock 5-10% off · upgrade" membership CTA from the cart and checkout surfaces. **Negative control:** assert in `src/test/cart-member-savings.test.ts` that no upgrade CTA string renders in cart or checkout; the assertion must fail if the CTA is restored.
- [ ] S-D03 (FR-051) [A1] Render the membership upsell on `src/routes/checkout.success.tsx` computed from the **real** order total: what the member price on this order would have been, and how many orders repay the membership. **Negative control:** render for an existing member and confirm no upsell appears.
- [ ] S-D04 (FR-051) [P] [A1] Render cumulative saved / would-have-saved in `src/routes/orders.tsx`. **Negative control:** an account with zero orders shows no figure at all rather than `RM 0.00`.
- [ ] S-D05 (FR-052) [A1] Every figure in S-D01..S-D04 derives from the single pricing helper in `src/lib/store-pricing.ts` — Constitution Principle II. **Negative control:** grep the touched files for arithmetic on price fields outside the helper and show zero.
- [ ] S-D06 (FR-053) [A1] No surface claims a saving the customer could not have obtained; a hypothetical is labelled hypothetical, in `src/routes/checkout.success.tsx`. **Negative control:** a member-only price shown to a non-member must read as "would have been", never as "you saved".
- [ ] S-D07 (SC-015) [A3] Measure the cart and the success screen at **375px** and desktop, recording DOM measurements — not screenshots alone — in `specs/006-store-commerce-operations/evidence/discount-sequencing.md`. **Negative control:** confirm the harness reports a failure when pointed at a deliberately broken selector.

### Phase 9.6 — US-Sweep (P0): the 25 unclassified admin.store routes (W5)

**Independent test:** 25 rows, zero `UNCLASSIFIED`, all stamped with one SHA.

- [ ] S-W01 (FR-054) [A3] Record the deployed SHA once from `https://ilwirsports.app/version.json` and freeze it for the whole sweep, in `specs/006-store-commerce-operations/inventory/store-admin.md`. **Negative control:** probe a nonsense path on the same host and confirm 404 — a 200 on everything means the probe proves nothing.
- [ ] S-W02 (FR-054, SC-016) [A3] Classify all 25 `src/routes/admin.store.*.tsx` routes **A/B/C/D** on the 009 model — A genuinely empty · B broken read · C a control that does not control · D demo presented as real — one row each in `specs/006-store-commerce-operations/inventory/store-admin.md`, naming the failing read for every B. Seed an admin session with `node scripts/qa-auth.mjs --json`; never drive the login form. **Negative control:** run one route as a non-admin and confirm the denial, so the sweep distinguishes "empty" from "not permitted".
- [ ] S-W03 (FR-056, SC-016) [A2] Fix every class-B route found by S-W02, editing the affected `src/routes/admin.store.*.tsx` files and their server functions, one row per fix in `specs/006-store-commerce-operations/inventory/store-admin.md`. **Negative control:** for each fix, confirm the read now returns rows AND that the surface still renders a distinct "couldn't load" state when the read is forced to fail — Constitution Principle V.
- [ ] S-W04 (SC-016) [A2] Every class-C control in `src/routes/admin.store.*.tsx` either acts or is removed, recorded in `specs/006-store-commerce-operations/inventory/store-admin.md`. **Negative control:** operate the control and observe the effect in the database; a control whose effect cannot be observed is class C still.
- [ ] S-W05 (SC-016) [A2] Every class-D surface is labelled as demonstration at runtime, in its own `src/routes/admin.store.*.tsx` file, recorded in `specs/006-store-commerce-operations/inventory/store-admin.md`. **Negative control:** confirm the label renders in the browser, not merely in source.
- [ ] S-W06 (SC-016) [A3] Merge the 25 rows into the 009 inventory so all **116** admin routes finally compare in one table, in `specs/009-admin-operating-surface/inventory/README.md`. **Negative control:** assert the merged count is exactly 116 and that no row is `UNCLASSIFIED`.

### Phase 9.7 — US-Premium (P1): the finish (W6-W7)

- [ ] S-P01 (FR-055, SC-017) [A2] Decompose `src/routes/admin.store.products.tsx` from **4,184 lines** to under **800**, extracting components and hooks into `src/components/admin/store/products/`. No behaviour change. **Negative control (this is the acceptance):** the existing tests must pass **UNEDITED** before and after. If a test had to change, revert the code — the change altered behaviour.
- [ ] S-P02 (FR-055, SC-017) [P] [A2] Bring every remaining store route over 800 lines under the ceiling — `admin.store.offers.tsx` (1,169). **Negative control:** same unedited-tests rule.
- [ ] S-P03 (FR-056) [A1] Every customer store surface renders distinct **empty / loading / restricted / failed / success** states, in `src/routes/cart.tsx`, `checkout.tsx`, `orders.tsx`, `product.$slug.tsx`. **Negative control:** force each read to fail and confirm "couldn't load" renders — never "none yet". A failed read rendered as absence is the exact defect Principle V names.
- [ ] S-P04 (FR-056) [A2] The same five states across every `src/routes/admin.store.*.tsx` route. **Negative control:** as S-P03, per route.
- [ ] S-P05 (FR-056) [A3] Keyboard and screen-reader pass over the refund control and the new discount surfaces, recorded in `specs/006-store-commerce-operations/evidence/store-a11y.md` with the axe version pinned and its ~50% WCAG coverage limit printed alongside the result. **Negative control:** introduce one known violation and confirm the run reports it.
- [ ] S-P06 (SC-017) [A3] Re-run the full gate after every wave — `npx vitest run --project unit` and `./node_modules/.bin/tsc --noEmit --pretty false` — and record file/test/failure counts in `specs/006-store-commerce-operations/evidence/gates.md`. **Negative control:** never report a piped exit code; `cmd | head` returns head's status, not the command's.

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
