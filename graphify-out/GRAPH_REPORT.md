# GRAPH REPORT — ILWIR commerce/store

nodes: 76 · edges: 23

## Hub nodes (highest degree)
- `src/lib/commerce-quote.ts` — degree 5
- `specs/006-store-commerce-operations/commerce-migration-review.md` — degree 4
- `supabase/migrations/20260907040000_products_public_read_anon.sql` — degree 4
- `HANDOFF.md` — degree 3
- `src/lib/store-pricing.ts` — degree 3
- `supabase/migrations/20260906111000_store_payment_attempts.sql` — degree 2
- `src/lib/admin.functions.ts` — degree 2
- `specs/006-store-commerce-operations/HANDOFF.md` — degree 2
- `supabase/migrations/20260906110000_commerce_quote_snapshot.sql` — degree 2
- `src/lib/commerce-quote.server.ts` — degree 2
- `src/lib/commerce-order.server.ts` — degree 2
- `src/routes/_tabs.store.tsx` — degree 2

## Clusters
### kernel (6)
- `src/lib/commerce-quote.ts`
- `src/lib/commerce-quote.server.ts`
- `src/lib/commerce-quote.functions.ts`
- `src/lib/commerce-order.server.ts`
- `src/lib/commerce-payment.server.ts`
- `src/lib/commerce-events.ts`

### store_lib (13)
- `src/lib/store.functions.ts`
- `src/lib/store-pricing.ts`
- `src/lib/store-public.functions.ts`
- `src/lib/store-public-client.server.ts`
- `src/lib/cart.functions.ts`
- `src/lib/orders.functions.ts`
- `src/lib/guest-checkout.functions.ts`
- `src/lib/store-shipping.ts`
- `src/lib/store-offers.ts`
- `src/lib/store-preview.functions.ts`
- `src/lib/admin.functions.ts`
- `src/lib/membership-perks.ts`
- `src/lib/membership.functions.ts`

### store_ui (23)
- `src/components/store/ActiveOrderNudge.tsx`
- `src/components/store/BoostBanner.tsx`
- `src/components/store/BoostDetailsCard.tsx`
- `src/components/store/Cart.tsx`
- `src/components/store/CartBoundaryFallback.tsx`
- `src/components/store/Checkout.tsx`
- `src/components/store/CommerceQuoteSummary.tsx`
- `src/components/store/DevPdpTools.tsx`
- `src/components/store/PowerUpRail.tsx`
- `src/components/store/ProductDetail.tsx`
- `src/components/store/ProductSpinViewer.tsx`
- `src/components/store/ProductUnavailable.tsx`
- `src/components/store/ProductVideo.tsx`
- `src/components/store/PromoBanner.tsx`
- `src/components/store/QuickAddSheet.tsx`
- `src/components/store/RewardLadder.tsx`
- `src/components/store/SizeGuideDialog.tsx`
- `src/components/store/Storefront.tsx`
- `src/components/store/StoreTeaser.tsx`
- `src/components/store/types.ts`
- `src/components/store/useAddToCartFlow.ts`
- `src/components/store/useStorefrontData.ts`
- `src/components/store/WishlistButton.tsx`

### routes (13)
- `src/routes/_tabs.store.tsx`
- `src/routes/cart.tsx`
- `src/routes/checkout.tsx`
- `src/routes/checkout.guest.tsx`
- `src/routes/checkout.success.tsx`
- `src/routes/orders.tsx`
- `src/routes/pro-insights.tsx`
- `src/routes/leaderboards.tsx`
- `src/routes/venues.$slug.tsx`
- `src/routes/_tabs.product.$slug.reviews.tsx`
- `src/routes/api.public.store-feed.google[.]xml.ts`
- `src/routes/sitemap-products[.]xml.ts`
- `src/routes/sitemap[.]xml.ts`

### migration (7)
- `supabase/migrations/20260906110000_commerce_quote_snapshot.sql`
- `supabase/migrations/20260906111000_store_payment_attempts.sql`
- `supabase/migrations/20260906112000_commerce_inventory_scope.sql`
- `supabase/migrations/20260907040000_products_public_read_anon.sql`
- `supabase/migrations/20260815072840_2c0a12df-bae6-4b5f-b22c-d4be4acadd62.sql`
- `supabase/migrations/20260822010000_dynamic_catalog_visible.sql`
- `supabase/migrations/20260706180512_ffcdc70f-d0e3-46b7-80e4-4c58c65bea48.sql`

### test (8)
- `src/test/commerce-quote.test.ts`
- `src/test/commerce-payment.test.ts`
- `src/test/store-public-products-anon.test.ts`
- `src/test/store-e2e-comprehensive.test.ts`
- `src/test/guest-checkout-promo.test.ts`
- `src/test/store-money-path-never-silent.test.ts`
- `src/test/hitpay-spec011-rail-verification.test.ts`
- `src/test/membership-tier-resolution-fail-closed.test.ts`

### probe (3)
- `e2e/overnight-store-probe.spec.ts`
- `e2e/overnight-store-probe2.spec.ts`
- `e2e/overnight-store-probe3.spec.ts`

### handoff (3)
- `HANDOFF.md`
- `specs/006-store-commerce-operations/HANDOFF.md`
- `specs/006-store-commerce-operations/commerce-migration-review.md`

## Navigation map
- Start: `HANDOFF.md` → anon RLS migration → `src/lib/store.functions.ts` → `src/lib/commerce-quote.ts` kernel.
- Money path: kernel → order.server → payment.server → quote.functions → Checkout/Cart UI.
- Proof path: commerce-quote.test + store-public-products-anon.test + e2e overnight probes.
- Risk path: store-pricing.ts (legacy-diverges) → ProductDetail display; admin.functions shipping (fail-closed guard).