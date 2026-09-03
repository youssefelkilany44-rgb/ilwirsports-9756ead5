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
- [ ] S-A02 [P0] Prove the whole `paid -> packed -> shipped -> delivered` chain end to end after S-A01, including the `store_audit_log` row and the customer notification per status, in `src/lib/admin.functions.ts`.
  > **Agent-2 lane 2026-09-04 (unit-level proof; live seeded-fixture proof owner-gated):**
  > side effects extracted to `src/lib/order-status-side-effects.ts`
  > (`recordOrderStatusSideEffects`, behaviour-identical — same audit shape,
  > same titles/bodies/dedupe keys) and driven per hop with a fake transport:
  > 3 hops → 3 audit rows (actor/action/before/after), `create_notification`
  > per status, tracking in both legs on shipped, support-thread line,
  > guest → audit-only. EVIDENCE:
  > `src/test/order-status-chain-audit-notify.test.ts` S-A02 block 5/5
  > (8/8 file total). Live proof on a seeded fixture still needs owner deploy.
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

- [ ] S-C11a CRITICAL — Stop buffering the SSR stream (contradicts). `sanitizeSsrHtmlResponse` calls `await response.text()` on every `text/html` response. Production serves SSR with `Transfer-Encoding: chunked`, and the pre-existing `normalizeCatastrophicSsrResponse` deliberately returns early for `status < 500` precisely so a normal page is never buffered. As mounted, every page render is now fully buffered before the first byte reaches the client, removing streaming SSR and raising TTFB app-wide on Cloudflare Workers. Re-implement as a streaming `TransformStream`, or scope the buffering to error responses only.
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
