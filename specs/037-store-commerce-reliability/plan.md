# Spec 037 — Architecture & release plan

## No-copy, Shopify-inspired architecture
Use the existing TanStack Start + Supabase + payment/webhook ledger, not a new commerce backend. Borrow publicly documented **concepts** (tracked inventory, order and fulfillment separation, quote authority, payment capture verification, automatic discounts, Merchant API feeds); do not copy Shopify source, licensed UI or privileged APIs. Preserve ILWIR's own restrained premium visual language, legible on mobile.

## Typed entity and money boundaries
1. **Catalog**: `products.product_kind` is the product/business classifier; `product_variants.stock` is physical stock only when type physical. For legacy unknown type fail closed and surface audit, never count 1m virtual placeholder as physical. `is_active && status=published` controls sellable stock; archived/draft stock may still exist on hand but should not be counted as public sellable inventory.
2. **Orders**: store catalog product purchase creates merchandise `order_items` and correct fulfillment path; entitlement-only `order_entitlements.kind=flex_entry` belongs to competition finance, not packing. Mixed orders must be split at line level; unknown stays visible but locked for fulfillment until classified.
3. **Quotes**: verified immutable server quote is authority for price, membership discount, promo, free gift, shipping, tax, total; never trust client arithmetic. Payment captured only from provider-confirmed signed event, dedupe and idempotency.
4. **Rail modes**: `sandbox` and `live` vaults and webhooks are disjoint; manual toggle not authorized in this release. Paid sandbox orders are never production GMV.
5. **Catalog publish**: `Deploy live` is an actual `deploy_store_live` RPC that promotes all staged drafts. Remove the persistent header button only with an accessible contextual Version/Release workflow preserving preview, audit and rollback. Do not silently auto-publish all drafts.
6. **Feeds**: public projection is sole product price/availability source; Merchant API replaces retired Content API; allow only explicit connection and provider receipts. Acceptable fallback scheduled XML is versioned and verified.
7. **Imports**: draft-only, outbound allowlisting, DNS rebinding/SSRF protection, size/time/content limits, input provenance, media rights and audit. Firecrawl/PagePilot/REA are candidates, not prerequisite tool installs.

## Delivery slices (single writer)
- Slice 037-A (P0): fix false physical inventory KPI with failing tests, preserve variant and order data.
- Slice 037-B (P0): classify product orders vs entitlements server-side, suppress fulfillment actions for Flex League and protect old URLs.
- Slice 037-C (P0): quote/discount/shipping/payment sandbox matrix with independent money reviewer and authenticated test actor.
- Slice 037-D (P1): staging/versions UX, admin tab nav, order quick actions, mobile a11y and role testing.
- Slice 037-E (P1): gift-with-purchase state machine, imports, Merchant API, analytics accuracy and tools.
- Slice 037-F: review + protected main guard + exact Lovable import + approved deployment + real Chrome smoke.
- Slice 037-G: monitoring for checkout errors, feed drift, unclassified receipts and stale analytics.

## R0 conflicts requiring care
- Owner says 'remove Deploy live' but staging currently contains unpublished drafts; deleting release path alone would strand existing drafts. Keep state and move publication to contextual release management.
- Owner says 30 units per Obsidian SKU but DB says 0. Needs an inventory source of truth and preview/confirm; no direct SQL or unsupervised adjustment.
- Owner wants flex/team league away from merchandise orders. Existing shared `orders` table is a money ledger used by other flows; preserve historical records and route UI/reporting by `order_items` / `order_entitlements` first, rather than destructive table migration.
- Owner wants real-time Shopify Live globe. Do not claim geolocation from guessed IP; only opted-in/legally permitted aggregate regional metrics, accurate server timestamps and event source.
- User-provided `shopify.com-design(2).md` may guide spacing/contrast only. Actual Shopify-Inter font or trademarks are not licensed by this file.

## Verification
Focused tests, TypeScript, no local mega-build (project rule), `node scripts/pre-push-main-guard.cjs`, upstream re-fetch, non-force push, Lovable exact SHA + deployed ID. Browser D uses 320/375/493/1280 for public store, cart, checkout, success and admin, with sandbox-only payment and no fake analytics/stock. Record errors and response headers. No customer data in logs.

## Independent review requirement
Money/auth/ledger code requires a different reviewer or secondary tool report before merge; UI-only inventory summary gets a pure test plus diff/security review. Separate FR and acceptance status in [tasks.md](tasks.md).
