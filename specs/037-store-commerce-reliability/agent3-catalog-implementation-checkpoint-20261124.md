# Spec037 Agent3 continuation — A04/A05/A06/A08/A09/A10 (24 Nov 2026 MYT)

**This is an integration handoff, not an Agent5 acceptance tick.** PR #183 remains draft, main protected, no live DB migration, no merchant publication, no Lovable production deployment.

## Recovered baseline
- Repository: `youssefelkilany44-rgb/ilwirsports-9756ead5`
- Branch: `agent/037-catalog-import-20261123` (isolated Windows worktree)
- Prior pushed SHA: `8c00c2e3f45fa04014421396c32b5ac8b8539cc5`
- Canonical Agent5 ledger: `specs/037-store-commerce-reliability/tasks.md`, not edited by Agent3.
- Previously delivered JSON importer, staff-only canonical draft writer, safe URL/redirect guard and synthetic marketplace XLSX tests were retained.

## New A09 implementation (still requires Agent1 release review)
- `src/lib/store-gift-policy.ts`: Zod campaign triggers (product/collection), minimum quantity/spend, gift quantity, membership tiers, start/end, optional selection, per-customer/global caps; pure eligibility reasoning using server trusted product prices; no payment calculator.
- `src/lib/store-offers.functions.ts` and `src/lib/store-offers.ts`: authenticated merchant mutation and configured campaign limits, variant ownership validation, variant availability for public customer chooser, campaign revision update.
- `src/routes/admin.store.offers/-gwp-section.tsx` plus `-gwp-campaign-fields.tsx`: merchant controls, existing published product/variant picker, eligible triggers, membership/time/quantity/caps, automatic/choice and activation.
- `src/components/store/GwpGiftPicker.tsx`, `src/components/store/Checkout.tsx`, `src/routes/checkout.guest.tsx`: customer gift variant chooser before canonical quote, both signed-in and guest quote plus order receive selected variant. No front-end money authority.
- `src/lib/commerce-quote.server.ts`, `src/lib/commerce-quote.ts`, `src/lib/commerce-quote.functions.ts`, `src/lib/orders.functions.ts`, `src/lib/guest-checkout.functions.ts`: existing Agent1 quote logic extended, qualifying local SKU price/qty only, gift zero-priced quantity, SKU stock/pinning, campaign revision checked under DB row lock; guest per-customer capped gift omitted (identity cannot be verified). Physical preorder gifts do not bypass stock and the DB claim guard explicitly rejects unreserved physical gifts.
- `supabase/migrations/20261123233000_spec037_gift_campaign_claims.sql`: additive campaign columns, restricted claims table, lock offer row atomically on order finalize, enforce global/customer caps, variant/zero-price/quantity/revision, claim reservation/commit/release lifecycle. Existing `finalize_personalized_commerce_quote` calls `reserve_commerce_quote_stock` and updates order `commerce_quote` in same transaction, so a rejected claim must roll back stock reservation.
- `src/test/037-agent3-gift-policy.test.ts`: 14 policy tests.
- `src/test/037-agent3-gift-claims.pglite.test.ts`: 8 tests executing **actual migration SQL** in disposable PGlite (first claim, global cap, release on failure, commit on paid, SKU fence, per-customer cap, stale campaign revision, rejection of physical gifts without real stock reservation). **This is not a live concurrent-shopper test.**

### Security/release gates for Agent1
1. Review trigger ordering against **current production migration history** and every order state/refund/chargeback path. This SQL has **NOT been applied to production**.
2. Run two-session real PostgreSQL concurrency test for final gift unit; test order failure/timeout/refund/cancel with actual stock reservations and payment receipt before approval.
3. Check migration security_definer `auth.role()`, role grants, update triggers, `updated_at` integrity, membership claim verification and stock consistency. Guest gift campaigns with customer caps must not grant a gift.
4. Ensure gift entitlement does not double issue on idempotent payment/retries; verify quote+order hash, delivery, shipping and real payment receipt.
5. If any gate fails, do not merge or deploy; amend PR #183 with Agent1 findings.

## A08 typed merchant product contract
- `src/lib/store-catalog-summary.ts`: safe typed server-projected product summary; includes kind, publish status and visibility, fulfilment/billing, collection, variant/SKU counts, **only verified local stock minus reservations**, media/alt/video readiness, shipping weight and download/free-claim policy. Raw supplier provenance and private metadata are never returned.
- `src/lib/store-bundles.functions.ts::listMerchantProductSummaries`: new authenticated and staff-permission-gated paginated server function, returns summary rows, malformed row IDs/reasons, count and next_offset. Reuses **existing** Supabase products/variants/images; no second engine.
- `src/test/037-agent3-catalog-summary.test.ts`: 9 projection/visibility/stock/privacy tests.
- `src/test/037-agent3-product-authoring.test.ts`: 9 tests for existing product-kind create/draft readiness schema, zero-price/free, physical shipping/stock, digital download/license code, external HTTPS, power-up, known MCP draft visibility restrictions.
- This does **not** constitute E2E creation, secure digital entitlement delivery, all admin UI field persistence, scheduled publish or real browser acceptance. Agent2 should consume the typed summaries, not expose draft rows publicly.

## A04/A05/A06/A10 current results
- A04: attempted live connected `store_import_marketplace_product` using `preferred_extractor=firecrawl_product`, a public ILWIR product URL and `confirm=false`. Returned internal tool error, no extraction, import receipt or draft/editor proof. Correct Lovable project `ILWIRSPORTS.APP` was discovered; its workspace lists Firecrawl and Apify as enabled connector *offerings*, not proof of configured project runtime credentials. Keep blocked.
- A05: prior typed JSON/private writer remains in PR; Agent4 needs to wire it into authenticated remote agent operations and test a real provider request/draft visibility.
- A06: synthetic TikTok/Shopee MY generated XLSX files reopened and validated by tests. TikTok official Seller Center bulk-upload docs require category-specific templates and one variant per row; no actual Seller Center import acceptance or SKU approval.
- A10: URL + JSON path converge on private draft writer in previous commit; duplicate import jobs/history UI with Agent2 still unimplemented/deployed.

## CI and safety
- Old PR #183 head's 22 GitHub Actions runs failed with no job steps/log payload. One Push Gate job rerun was accepted, but new job `137818607225` also failed before emitting steps; unrelated Spec037 PR #177 had similar workflow failures. Root is **unknown**, possibly Actions runner/account/billing/workflow provisioning; investigate on the GitHub Actions run page rather than attributing failures to code. Do not bypass.
- Existing importer source foundation had previously passed 86/86 plus 4/4 focused security and a full TypeScript compile **before** this new work; not a substitute for new compile.
- **Final combined local regression: 85/85 tests across nine suites (exit 0).** New-file scoped ESLint exit 0; `git diff --cached --check` exit 0; `node scripts/review-diff.cjs` zero findings; full TypeScript `tsc --noEmit -p tsconfig.json` compiler exit 0 with increased Node heap (the PowerShell wrapper separately failed reading a missing temporary log file, not compilation). GitHub Actions CI and live browser acceptance remain separate pending gates.
- No production asset, product, price, inventory, order, payout or publication mutated in this Agent3 continuation.

## Agent coordination
- **Agent1:** owns canonical quote/payment/stock; review migration and concurrency/refund tests before apply. Correct Lovable project's production Supabase read-only schema check confirms old `orders.commerce_quote`, `product_variants.reserved` and `store_gwp_offers.updated_at`, but **no** new gift-campaign columns or `store_gwp_claims` table; migration not deployed. Never duplicate calculator.
- **Agent2:** consume `listMerchantProductSummaries` typed result, integrate mobile admin index + import jobs/history and authoritative draft-publish UX.
- **Agent4:** make structured-agent JSON and URL import accessible through authorized MCP/agent operations with requestId idempotency; capture real Firecrawl receipt.
- **Agent5:** keep all six annotations unaccepted pending actual deployed merchant/browser end-to-end; request review/merge after gates and record live receipts in canonical ledger only when true.

## Architectural references
- Reuse Medusa-style promotions + bounded inventory reservation; WooCommerce-style virtual/downloadable capability separation, Shopify-style canonical product lifecycle. These are patterns, not copied code or backend replacement. ILWIR remains Supabase-authoritative.

**Status:** Implementation source delivered into PR #183 only if a subsequent commit/push receipt confirms it; this checkpoint alone cannot assert a push, merge, live acceptance, or successful marketplace upload.
