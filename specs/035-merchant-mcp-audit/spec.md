# Spec 035 — ILWIR SPORTS merchant MCP integrity and live availability

## Clarified owner intent (2026-11-08)
- MCP-only business data changes: do not bypass ILWIR SPORTS MCP with Lovable SQL or direct database patching.
- Obsidian Energy base prices: Signal Jersey RM35, Match Kit RM75, Complete Player System RM110, each across all sizes and every price source.
- Malaysia shipping free on every physical order with no threshold **now**. Preserve configured foreign rates; Singapore, Indonesia and Thailand can later be set to RM20 each, other international to RM50, or any reasonable rate through MCP inputs without a redeploy. International physical checkout remains available for configured regions. Digital-only fulfillment remains available.
- All 157 connected remote MCP tools require individual capability/description/authorization review. Do not write fake orders to prove mutation paths.
- Owner wants product creation from a URL, product photos (add/remove/replace/primary), publish workflow, featured/SEO links and five ILWIR pillars (Iman, Leadership, Workrate, Ikhlas, Respect).
- MCP is reachable independently of ChatGPT UI, but network/server/OAuth outages remain possible. Add transparent monitoring/alerts; do not promise impossible uninterrupted connectivity.

## User stories and success
1. As a store manager, preview a kit price change and confirm it once; all product, package, and variant prices become consistent in one transaction, with durable audit and stale-preview denial.
2. As a manager, preview a single shipping-region update; confirm once to set MY=0/no threshold **without touching foreign rates**, and later edit SG/ID/TH/BN/INTL independently using amounts and optional free-shipping thresholds. Server quotes the selected region accurately or refuses an unconfigured region.
3. As a shopper, the product card, cart, quote and paid order agree on price; member discounts are transparently separate, and no unverified apparel gender or age-group is fabricated.
4. As a creator, I can import a URL into an inactive draft, attach an owned/licensed photo, fill real descriptions and five pillars, preview, then confirm publish through protected MCP tools.
5. As an operator, I can identify each tool's read/write/upload behavior, required role and safe preview/confirm steps, with a known proof level.
6. As an admin, I can tell whether remote /mcp and OAuth discovery are operational; disconnection requires client reauthorization rather than bypassing authentication.

## Edge cases
- Guest vs staff/admin/host isolation, invalid/expired OAuth, stale previews, partial inventory, simultaneous edit, retry after success, unknown kit/package, missing country-specific rate, configured foreign addresses, digital-only bag, historical foreign orders, cancellation before charge, feed cache.
- Production mutation only from explicit owner-authorized preview+confirm; mutation DDL itself must not contain seed/update of live product prices or shipping rows.
- Existing orders, SKU identities, stock/reserved, member discounts, taxes, payment method and reward history preserved.

## Acceptance classification
SOURCE_PRESENT / UNIT_TESTED / DISPOSABLE_PG_TESTED / CONNECTED_MCP_READ_PROVEN / CONNECTED_MCP_WRITE_PROVEN / DEPLOYED_BUNDLE_PROVEN / PHASE_D_BROWSER_PROVEN are separate statuses. No implicit promotion between them. See 157-tool-audit.md for all individual entries.
