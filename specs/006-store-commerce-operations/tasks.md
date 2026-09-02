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

- [ ] S-A01 [P0] Reproduce and fix Mark Packed in `src/routes/admin.orders.$id.tsx` / `updateOrderStatus` in `src/lib/admin.functions.ts` — reported "Something went wrong" twice on a PAID order 2026-09-02. Capture the server error before changing code; a UI-only fix is not acceptable if the mutation is failing.
- [ ] S-A02 [P0] Prove the whole `paid -> packed -> shipped -> delivered` chain end to end after S-A01, including the `store_audit_log` row and the customer notification per status, in `src/lib/admin.functions.ts`.
- [ ] S-X01 [P0] Re-verify the deployed SHA in `/version.json` before every TestSprite run and record it alongside the result. The emitter fix landed in `ba6538ebc`; verification was impossible before it.

## Phase 1 — Customer journeys (Agent 1)

- [ ] S-C01 [P0] [Agent1] Walk guest checkout end to end in the connected browser against the deployed SHA, HitPay **sandbox** only, and record each step in `specs/006-store-commerce-operations/evidence/guest-checkout.md`. Do not complete a real paid order.
- [ ] S-C02 [P0] [Agent1] Prove `reserve_order_stock` actually creates a `stock_reservations` row for a guest order (null owner path) and that release/expiry clears it.
- [ ] S-C03 [P0] [Agent1] Walk signed-in member checkout the same way; record in `evidence/member-checkout.md`.
- [ ] S-C04 [P1] [Agent1] Resolve the contradictory discount messaging in `src/lib/cart.functions.ts` and the cart UI: first-purchase welcome 10% renders beside "Unlock 5-10% off · upgrade". Needs owner decision §6.2 before the copy is finalized; the audit of where each string renders does not.
- [ ] S-C05 [P1] [Agent1] Prove the wishlist heart toggles and persists across reload in `src/routes/product.$slug.tsx` and `toggleWishlist`. TestSprite reported it never filling; that report is unconfirmed and may be a false negative.
- [ ] S-C06 [P1] [Agent1] Prove cart quantity +/- and remove update totals and survive reload in `src/routes/cart.tsx`.
- [ ] S-C07 [P1] [Agent1] Prove PDP variant and size selection drives the cart line actually added, in `src/routes/product.$slug.tsx`.
- [ ] S-C08 [P1] [Agent1] Audit `/orders` order history and tracking display for a member with at least one real order.
- [ ] S-C09 [P2] [Agent1] Mobile (375px), RTL and keyboard/a11y pass over every customer Store route; record DOM measurements, not screenshots alone.
- [ ] S-C10 [P2] [Agent1] Empty, loading, restricted, failed and success states for each customer Store route.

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

- [ ] S-M01 [P0] [Agent2] Inventory all 25 store MCP tools in `src/lib/mcp/tools/` against the §5.3 contract, one row per tool. **Registration is proven the way the season-close 404 was found — by confirming the tool is reachable, not by reading its definition.**
- [ ] S-M02 [P0] [Agent2] Prove every read tool is genuinely read-only, with a negative control attempting a write through each.
- [ ] S-M03 [P0] [Agent2] Prove `publish-product-with-confirmation` and `attach-product-media-with-confirmation` actually require confirmation rather than merely being named for it.
- [ ] S-M04 [P1] [Agent2] Prove mutating tools write audit rows naming the actor and are idempotent on repeat invocation.
- [ ] S-M05 [P1] [Agent2] Prove no generic catalog-write tool and no service-role bypass is reachable by a non-staff user; extend `_store-catalog-guard.ts` coverage if a hole is found.

## Phase 4 — Cross-cutting

- [ ] S-X02 [P1] Webhook proof in sandbox: a duplicate HitPay event must not double-apply, observed against the deployed build, not only in `hitpay-idempotency.test.ts`.
- [ ] S-X03 [P1] Email delivery remains UNVERIFIED. Prove one real send end to end or keep it marked unverified — DNS records are not delivery proof.
- [ ] S-X04 [P2] Selective TestSprite re-run after browser proof, targeting only journeys a human already walked. Record credit spend and separate false positives from reproduced defects.

## Explicitly NOT reopened

Per the PHASE-A "what is NOT wrong" list, do not rebuild: the HitPay webhook, idempotency gate,
single-source pricing, member discount, promo engine, FCM and email fallback, cart query-key
handling, the importer, or SEO/JSON-LD/sitemaps. Reopen a row only when the audit proves it
incomplete — and then record the proof.

**Correction on record:** the sitemap MIME finding raised on 2026-09-02 was a measurement error.
Every sitemap returns `application/xml` on **GET**; only **HEAD** falls back to the HTML shell type.
Crawlers use GET. `store-launch-readiness` row 14 had already recorded this correctly. No task.
