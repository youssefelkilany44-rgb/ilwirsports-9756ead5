# Phase B / SpecKit technical plan — 036

## Work packages and ownership
1. **Commerce money display P0** (ProductDetail.tsx, new pure presentation helper, quote parity tests). Current `quoted` already validates currency, variant, quantity and customization; selected package and hero should consume ONLY that verified quote. Unselected packages show catalog price; savings labels only if quote returns them. Sticky bar shows server merchandise total for qty. No changes to discount math or DB.
2. **Checkout E2E P0** (commerce-quote resolver, cart/checkout, member, XP and promo code functions): isolated guest/Pro/Elite/reward and combination matrix. Quote is money authority; immutable order snapshots; free MY address, foreign regions. No charge in production.
3. **Users mobile P1** (admin.users.tsx, LiveViewGlobe.tsx, UsersAnalytics.tsx): minimum touch sizes and horizontally scrollable tables; no-geo actionable fallback. Prove no fabricated region values. Code and browser screenshot at 320/375/536.
4. **Marketplace P1** (admin.store.products.tsx, -import-sources-panel.tsx, MarketplacePreflightPanel.tsx, marketplace-template.server.ts, export functions): align official seller template category+version; per-product column/parcel/photos checks, rejected report; tests for xlsx actual format. No Seller Centre proof until authorized.
5. **Import/MCP P1** (product-import.functions.ts, import_product_url_as_draft, store_import_marketplace_product): adopt public URL extraction with robust SSRF/RFC1918 block, limits, idempotency, preview-before-write; add bounded dataset URL import MCP tool only if not already supported (avoid duplicate tools). OAuth staff actor; no raw SQL DML.
6. **Promotions/homepage P1** (offers, admin.store.tsx, homepage route, orders/quote): distinct draft-vs-live states, contextual release button, server/preview parity; never remove rollback.
7. **Analytics/Brain P1** (admin.store.analytics, store-admin.functions, store-brain.functions, engagement/tracking schema, notifications/Firebase): event definitions, dedupe, timestamps, payment mode/role, session identity and consent; marketing plan→approval→scheduler→send→outcome with failure monitoring and unsubscribe; avoid autonomous unapproved outreach.
8. **Health/security/feed/wishlist P1** (store-health.server.ts, public catalogue projection grants, FeedDiff, wishlist-alert rules): protect raw table, avoid false-negative or false-green; validate channel feed URLs and variant titles; event vs delivered queue separation.
9. **Release D**: targeted Vitest, tsc, code review/Constitution checks, protected guarded push and Lovable publish; live role/browser smoke and provider sandbox tests. Do not run local production build if project guard forbids.

## Evidence classes
SCREENSHOT / SOURCE_INSPECTED / MOCK_TESTED / DISPOSABLE_DB_TESTED / CONNECTED_MCP_READ / CONNECTED_MCP_WRITE / PUBLISHED_CUSTOM_DOMAIN / ROLE_BROWSER_E2E / EXTERNAL_PROVIDER_ACCEPTED.

## Research anchors
- Shopify sale prices vs discounts: https://help.shopify.com/en/manual/products/details/product-pricing/sale-pricing
- Shopify analytics fields: https://help.shopify.com/en/manual/reports-and-analytics/shopify-reports/report-types/analytics-fields
- Shopify marketing workflows: https://help.shopify.com/en/manual/promoting-marketing/create-marketing/shopify-messaging/marketing-automations
- Apify datasets: https://docs.apify.com/storage/dataset
- TikTok Shop MY bulk listing: https://seller-my.tiktok.com/university/essay?knowledge_id=7753778887919361&lang=en
- PagePilot URL-to-draft comparison (not a code dependency): https://pagepilot.ai/ai-product-pages
- Malaysia PDPA regulator: https://www.pdp.gov.my/

## SpecKit Phase A2/B2/C2/D2 — new 14 annotations

A2: Document 33 source-to-screenshot mappings, separate canonical/backend state from browser telemetry. Record ambiguous data sources, privacy and external acceptance gates. Source reference `new-14-annotations.md`.
B2: First safe increments repair join payment status visualization; honest zero onboarding event message; user analytics retry; icon publication wording. Follow with source-driven full mobile IA, time-range/provenance, SEO editorial pipeline, app identity manifest/cache resolver, and protected incident alerts.
C2: Isolated Vitest for payment-state display and truthful onboarding/error/icon copy, TS source lint/security review, PostgreSQL exact-query parity. Browser role and device testing at 320/375/536/desktop; do not send messages, geolocate unconsenting users, publish articles/icons or real-money charge.
D2: Protected fast-forward push + explicit Lovable publish; confirm served fingerprint. Verify live paid/free session journeys, admin analytics, and PWA icons independently. Update all 33 statuses and HANDOFF; preserve historical gaps.
Architecture: `session_participants`/participant_payments for joining; `profiles.onboarded` for completion; `analytics_events` only for browser-step coverage; `client_errors` groups and `client_error_occurrences` per-user; `admin-user-journey.functions.ts` 13-source allow-listed telemetry; `branding_assets` is not by itself the public PWA manifest. No read of unauthorized raw product tables.
Research: https://help.shopify.com/en/manual/reports-and-analytics/shopify-reports/live-view ; https://developers.google.com/analytics/devguides/collection/ga4/reference/recommended-events ; https://developers.google.com/search/docs/fundamentals/creating-helpful-content
