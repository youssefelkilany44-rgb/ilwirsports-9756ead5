# Worker A — Store + HitPay, Wave 2 release (2026-09-08)

Branch: `feat/w3-store` from canonical tip `923a44489`. Worktree:
`D:\app\ilwirsports2\_codex_work\ilwir-w3-store`. No push, no merge,
no stash. `supabase/migrations` READ-ONLY (no migration file touched);
no shared-boundary file edited (routeTree, __root, global CSS, generated
types untouched).

## DID

1. **Storefront public-catalogue verification (guest path).** STATIC: `listProducts`
   and `getProduct` (`src/lib/store.functions.ts:9-165`) read exclusively through
   `PUBLIC_PRODUCTS_VIEW` (`store_public_products`) via `getPublicStoreClient()`
   (`src/lib/store-public-client.server.ts`), which uses `SUPABASE_URL` +
   `SUPABASE_PUBLISHABLE_KEY` only — no service role, no authenticated session,
   guest-capable. Children (images/variants/packages) are fetched explicitly by
   product id (`hydratePublicProductChildren`), never via PostgREST embed
   inference; a failed child read THROWS (`PublicCatalogueError`) instead of
   rendering a priceless PDP. No second copy of the release predicate exists in
   the server query (pinned by `store-public-products-anon.test.ts`). PDP
   package rule: package-based products sell only packaged variants; others sell
   all variants (`store.functions.ts:98-107`).
2. **LIVE read-only anon probe (evidence, not a claim).** Ran a publishable-key
   `GET /rest/v1/<table>?select=id` with `Prefer: count=exact` (the same read any
   visitor's browser performs; key never printed, script kept outside the repo):
   - `products` → **200, 0 rows** — confirms the premise: the raw table yields
     nothing to anon.
   - `store_public_products` → **404 PGRST205** (`Could not find the table
     'public.store_public_product...'`); `store_public_product_variants` → same
     404. The views do **not** exist in the live DB: migration
     `20260907040000_products_public_read_anon.sql` is still owner-pending, so
     the guest storefront is dark in production until the owner applies it.
     Consequence: the "4 published products render via the view" step is
     **code-verified + unit-pinned but NOT live-proven** (see NOT PROVEN).
     The count-4 reference is the stranger-view fixture
     (`public-catalogue-health.test.ts:53-57`: 4 products / 12 variants visible,
     raw `products` denied) and the pre-fix sitemap advertising four product
     URLs while `/store` served zero.
3. **Quote coherence PDP→cart→checkout→order→receipt, integer cents.** STATIC:
   one monetary authority — guest (`createGuestOrder`,
   `guest-checkout.functions.ts:131-132`) and member (`orders.functions.ts:335-336`)
   both enter `createQuotedOrder` (`commerce-order.server.ts`), which RE-RESOLVES
   the server quote and rejects unless `quote_hash` matches
   (`"Your price changed..."`). Client payloads carry only
   `variant_id + quantity + expected_quote_hash` (GuestOrderSchema has no price
   field); `Cart.tsx`/`Checkout.tsx` price math is display-only. Integer cents
   end to end: `cents()` guard, BigInt `percentOf`/`allocate` in
   `commerce-quote.ts`; payment start re-verifies hash, total, currency and
   positivity (`requirePayableQuote`, `commerce-payment.server.ts:4-22`).
   Guest and member payment both converge on `startQuotedStorePayment`
   (guest `startHitpayGuestCheckout`, member `startHitpayCheckout`).
   Receipt: guest `getOrderByToken` (token-gated, includes `payment_mode`);
   member via owned order read. Logical guest+member walk completed with no live
   charge (no provider call exists in this environment).
4. **HitPay SANDBOX: BLOCKED_EXTERNAL + runbook.** Credential search: `.env`
   contains NO `HITPAY_*` variable (verified by name listing; values never
   read). `.env.example` contains no HitPay names. The only approved secret
   mechanism in repo docs is **Lovable Cloud → Secrets**
   (`docs/hitpay-deploy-checklist.md` §1: `HITPAY_API_KEY`, `HITPAY_SALT`,
   `HITPAY_MODE`, `PUBLIC_APP_ORIGIN`), which is not reachable from this local
   Windows worktree. `src/lib/hitpay-simulator.functions.ts` is an admin-gated
   notification simulator, not a provider round-trip. No approved local source
   exists, so **no sandbox provider call was made** and none is claimed.
   `SANDBOX_PROVIDER=BLOCKED_EXTERNAL`. Exact runbook below (§SANDBOX RUNBOOK).
5. **Shared boundary verified, not duplicated.** UNIT (`hitpay-one-provider-boundary`,
   17 files green): all six money paths (competition entry, flex entry,
   membership billing, store checkout, refund adapter, admin replay) resolve
   credentials through `hitpay-mode.ts`; none reads `process.env.HITPAY_API_KEY /
   HITPAY_SALT` directly. Team + Tournament entries both funnel through shared
   `startEntryCheckout` (`leagues.functions.ts:791`,
   `tournament-registrations.functions.ts:411`) and are confirmed by the one
   webhook via `parseEntryTag`. One webhook route, one credential resolver, one
   quote engine.
6. **Importer retry + manual publish UX.** STATIC: MCP import dedupes by
   `metadata.imported_from` — retry returns the SAME draft
   (`already_imported: true, remained_draft: true, published: false`), never a
   second row (`import-product-url-as-draft.ts:112-133`); media/audit failure
   rolls the draft AND stored assets back (no orphan, no half-draft). Server
   `persistImportDraft` is request-id idempotent with payload-hash receipt:
   retry recovers the same row, never upserts over operator edits, provenance
   (`imported_from`, provider, attempts, trace_id) preserved
   (`src/server/import-draft.ts`). Nothing auto-publishes on either path
   (`is_active: false, status: "draft", catalog_visible: false`). Manual publish:
   `upsertProduct` validates ONLY on publish intent
   (`shouldValidateProductCatalogTruth`; edits save frictionless) and blocks
   with joined human sentences (`Can't publish product: Add a public product
   title. ...`, `admin.functions.ts:1107-1123`); validator strings are plain
   language (`store-product-truth.ts`: "Set a verified selling price greater
   than zero.", "Attach at least one stored product image or video poster.").
7. **Defect fixed (bounded, owned file): stale "Still hardcoded" comment.**
   `api.public.webhooks.hitpay.ts:803-808` claimed
   `guest-checkout.functions.ts:315` and `orders.functions.ts:861` still
   hardcoded `mode: "live"` for `recordStoreEvent`. Neither file contains
   `"live"` or `recordStoreEvent` any more — the claim was left behind by the
   refactor. The only remaining hardcoded `"live"` sites are the two
   human-verified manual-money paths in `admin.functions.ts`
   (`approveManualPayment:486`, `updatePaymentStatus:2892` — DuitNow/admin
   approvals are real bank money with no sandbox equivalent, so `"live"` is
   correct there). Replaced the stale paragraph with current truth. No behavior
   change.

## FILES

- `reports/w3-store.md` (this report — owned)
- `src/routes/api.public.webhooks.hitpay.ts` (comment-only correction, §DID.7)

## TESTS (focused vitest, local `node ./node_modules/vitest/vitest.mjs run --project unit`)

Batch 1 — 15 files, **133 passed**: hitpay-one-provider-boundary,
commerce-quote, commerce-quote-resolver, public-catalogue-boundary,
store-public-products-anon, public-catalogue-health, hitpay-webhook-contract,
hitpay-webhook-retry, hitpay-idempotency, hitpay-sandbox-credentials,
commerce-order-writer, commerce-payment, product-import-normalize,
product-import-reader, import-draft-injection-contract.

Batch 2 — 17 files, **213 passed**: store-launch-lock, store-projection-audit,
storefront-thumb-wiring, catalogue-consumers-converted, hitpay-mode,
hitpay-cutover-salt, hitpay-live-preflight, hitpay-preflight-certification,
hitpay-fulfilment-never-silent, hitpay-webhook-idempotency-sandbox (incl.
self-provisioned-Postgres 23505 + DROP-constraint control),
hitpay-spec011-rail-verification, mcp-store-catalog-guard,
store-feed-catalog-truth, reserve-order-stock-guest-fix, entry-checkout,
checkout-discounts-order-summary, checkout-discount-rows-invariant.

Total focused: **32 files, 346 tests, 0 failed.** Full suite NOT run (per scope).
`tsc --noEmit` on the touched handler: no type change possible (comment-only);
full tsc gate left to the integrator (untouched by this worker). The comment
fix (§DID.7) landed after the two batches, so the four files covering the
edited handler were re-run post-edit: `hitpay-webhook-contract`,
`hitpay-webhook-idempotency-sandbox`, `hitpay-one-provider-boundary`,
`hitpay-fulfilment-never-silent` — **4 files, 38 tests, all green.**

## DEFECTS

1. Stale "Still hardcoded live" comment — fixed (§DID.7). No test referenced it.
2. NOT a defect (recorded to stop re-report): `admin.functions.ts:486,2892`
   `mode: "live"` on manual DuitNow/admin approvals is correct — human-verified
   real money, no sandbox equivalent.
3. NOT a defect: `Checkout.tsx:179` hardcoded `25000/1000` shipping lives in
   `normalizePreview`, the synthetic admin-preview basket path only (documented
   in place); the customer path uses server `shipping_rates`.

## NOT PROVEN

- The 4 published products rendering via `store_public_products` in production:
  code path + unit fixtures verified; live DB returns 404 for the views until
  the owner applies `20260907040000` (six-migration apply still pending per
  HANDOFF). Guest storefront stays dark until then.
- No sandbox or live HitPay round-trip from this environment
  (`SANDBOX_PROVIDER=BLOCKED_EXTERNAL`): no create, redirect, webhook delivery,
  ledger write, duplicate, late, closed-order, or refund exercised against a
  provider. Webhook/idempotency/amount/mode behavior is UNIT-evidence only.
- Guest+member checkout walked logically (code + schema), not executed against
  a live DB or provider. No charge made, sandbox or otherwise.
- Device, Publish, and migration-apply gates remain owner-side.

## SANDBOX RUNBOOK (exact, for the runner with Lovable Cloud Secrets access)

Preconditions (assert BEFORE creating anything):
- Lovable Secrets hold the SANDBOX pair only: `HITPAY_MODE=sandbox`
  (lowercase), sandbox API key, sandbox salt. Names only — never paste values
  into chat/logs. `resolveHitpayCredentials("sandbox")` must pick
  `HITPAY_SANDBOX_API_KEY` over the shared fallback; `HITPAY_LIVE_*` must be
  ABSENT during this run (a present live key is fine only if mode-specific
  resolution is asserted first — print `mode` + key-source NAME, never values).
- Provider host assertion: `hitpayPaymentRequestsUrl("sandbox")` ===
  `https://api.sandbox.hit-pay.com/v1/payment-requests`. Any request to
  `api.hit-pay.com` aborts the run.
- Target order is a quoted sandbox order: `orders.payment_mode='sandbox'`,
  `status='pending'`, `total_cents>0`, `commerce_quote.quote_hash` verifies.

1. **Create.** Member or guest checkout → `startQuotedStorePayment` POSTs
   form-encoded `{amount: (grand_total_cents/100).toFixed(2), currency,
   reference_number: <order.id>, redirect_url: <origin>/checkout/success?...,
   webhook: <origin>/api/public/webhooks/hitpay, name, email, phone}` with
   header `X-BUSINESS-API-KEY: <sandbox key>`. Assert 200 + `provider.id` +
   `provider.url`; assert `payments` row created `pending` with `provider_ref`.
2. **Redirect.** Open `provider.url`, pay with `4111 1111 1111 1111`, any future
   expiry, any CVV. Land on success URL.
3. **Webhook.** HitPay POSTs to `/api/public/webhooks/hitpay` (form or JSON).
   Assert: HMAC verifies under the SANDBOX salt
   (`signature_verified_with_secondary_salt` must NOT appear unless mid-cutover);
   `deliveryModeFromSalt` = sandbox matches `orders.payment_mode`.
   Assert `orders.status='paid'`, `payments.status='succeeded'`, one
   `webhook_events` row, `store_events.payment_success` with `mode='preview'`
   (sandbox money must NEVER land as `live`), receipt shows sandbox mode.
4. **Duplicate.** Dashboard → Resend the same delivery. Assert `200 "duplicate
   ignored"`, `hitpay_webhook_events` still ONE row for
   `(payment_request_id, event_type)`, no new `payment_audit_logs` /
   `flex_players` rows.
5. **Late.** Deliver a `failed`/`pending` topic for the same payment AFTER
   success. Assert `200`, `webhook_stale_event_ignored`, ledger untouched
   (`payments.status` stays `succeeded`, order stays `paid`).
6. **Closed.** Fresh order → cancel it (`cancelled`) → deliver `completed`.
   Assert `200 "Order already closed"`, `webhook_paid_after_order_closed`,
   order REMAINS `cancelled` (never auto-fulfilled; human reinstates or refunds).
7. **Refund.** Sandbox refund via the `hitpay-online` adapter only: assert its
   base URL is `hitpayApiBase("sandbox")` paired with the SANDBOX key
   (pinned by `hitpay-one-provider-boundary`). Assert order → `refunded`,
   ledger row updated (never deleted), cancel/refund responses truthful about
   provider acknowledgement.
8. **Close-out.** Export `webhook_events` + `payment_audit_logs` for the run's
   order ids; confirm zero `amount_mismatch`, zero `mode_mismatch`, zero
   `fulfilment_failed` rows before declaring the sandbox rail healthy.

## INTEGRATION NOTES

- No shared file touched; nothing to port except the comment paragraph.
- `supabase/drafts/` untouched — no draft SQL was needed (no schema change).
- `node_modules/` installed in this worktree for the test runs (gitignored,
  uncommitted, not part of the diff).
- Next owner steps unchanged: apply the six migrations in
  `APPLY-ORDER-VERIFIED.md` §3 order, Publish, then run this runbook's steps
  1–8 against the deployed origin before any live cutover.

## HITPAY_LIVE_CUTOVER_READY = NO

Justification: (a) no provider round-trip has ever been executed from any
environment in this release line — sandbox health is unit-evidence only;
(b) the public catalogue views (which the paid storefront reads) are absent
from the live DB, so the shop cannot take money in production yet regardless
of payments; (c) the runbook above through step 8 green is the minimum
precondition for re-asking, plus the owner migration apply + Publish.
