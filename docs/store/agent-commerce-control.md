# ILWIR SPORTS commerce agent surfaces — November 8, 2026

## Recovery and scope

The connected ILWIR SPORTS ChatGPT MCP works again after the owner reconnected OAuth. The read-only `echo`, `admin_store_overview`, `admin_list_products` and product-detail calls succeeded against `https://ilwirsports.app/mcp`. The installed App configuration uses the canonical host, not the redirecting `lovable.app` alias. Do **not** weaken the OAuth client-claim/issuer checks or introduce a second public unauthenticated admin endpoint.

At this checkpoint there are **157 existing remote MCP tools** for product/content drafts, safe live changes, variants/packages/media, orders/fulfilment/refunds, promos/marketing, payments, sales analytics, audit, session administration and many other ILWIR workflows. The **new** staff-only `store_operations_health` tool is a planned 158th remote MCP tool, not available from the published client until the source is released and the connector tool list is refreshed.

## Browser WebMCP versus server MCP

Lovable's [agent integration guidance](https://docs.lovable.dev/features/agent-integrations#let-browser-agents-use-your-app) distinguishes:
- Remote MCP: ChatGPT, Claude or other connected assistants call `/mcp` with OAuth, staff/owner authorization, server-side business authority and telemetry.
- Browser WebMCP: an agent in a compatible browser accesses *the tab currently open*, using experimental `document.modelContext.registerTool`. Browser tools do not appear in the remote MCP list and must not be used as a replacement for server authorization.

The product page now registers two **page-local, best-effort** browser tools, only for a public `/product/:slug` page:
- `ilwir_store_list_visible_kits`: reads the kit choices and price text actually rendered in the tab. Read-only.
- `ilwir_store_select_visible_kit`: invokes the same reversible package-selection button the shopper uses. **Never** adds to cart, checks out, charges a card, sends a message or changes server data.

Registrations are aborted on React unmount and silently skipped on unsupported browsers. Tool handlers check the current URL and product root again at every execution. There is no client-side service-role credential or arbitrary script/SQL interface.

## New staff-only operations diagnostic

`store_operations_health` returns real variant stock/reservations, package-price comparison, preorder vs zero-stock flags, configured shipping-region codes and their charges/free threshold. Input allows an optional product UUID and a bounded product limit. Every query is read-only; every request checks one of `admin`, `super_admin`, or `store_manager`. It refuses to silently truncate large variant/package lists.

The shipping result is **configured shipping-rate data, not evidence of all checkout eligibility**. It must not claim a country is allowed solely because a rate row exists. Stock marked `preorder` remains distinctly labeled rather than being falsely described as unpurchasable.

### Live diagnostic facts before change

- Published Obsidian Energy: 30 variants, each with zero recorded stock, product `preorder=true`.
- Package prices: RM79, RM119, RM149 before shopper discount; not the requested RM35/RM75/RM110.
- `shipping_rates`: MY, SG, BN, TH, ID, and INTL. Malaysia rate RM10 and free threshold RM250. The requested MY-only/free shipping policy has **not** been applied.
- No product, inventory, price, shipping, order, refund or customer records were written during this work.

## Shipping/inventory/fulfilment extensions still pending

Prioritize safely scoped tools over a generic high-privilege CRUD endpoint:
1. Store shipping rules with dry-run quote, an explicit normalized destination, a *reusable non-stale confirmation token* for the exact intended policy change, an audit event, and transaction-safe/idempotent confirmation. Require admin/store_manager; never call unreviewed SQL.
2. Inventory adjustments with named variant ID, authorized reason, expected current stock, small capped delta, confirmation and audit. Do not infer stock from preorder sales.
3. Fulfilment/payout/returns readiness and reconciliation. Keep shipment data free of unneeded customer PII, and require approvals before refunds or label purchases.
4. Browse product collection/SEO readiness through existing read-only tools first. Do not duplicate the ~157 established tools.
5. Use WooCommerce/Shopify-like status and webhook/reconciliation ideas, not an implicit Shopify API. ILWIR uses its own Supabase/commerce schema.

## Release gates

- Unit tests on the pure inventory/shipping summaries, WebMCP page safety, role/limit/source contract.
- Existing MCP liveness/timeout tests and TypeScript typecheck.
- Pre-push guard, non-force GitHub main integration and Lovable source SHA verification.
- Live `echo` and `admin_store_overview` after publication. **New tools may require connector refresh**; do not call newly registered tools working merely because old tools work.
- Chrome WebMCP feature-flag test on `/product/ilwir-obsidian-energy`; no cart, checkout or money mutations.
- Maintain the separate Spec 034 deployment/host-phone QA blockers; do not mark them done here.

Reference sources: Lovable agent integrations documentation (November 2026), Chrome WebMCP imperative API documentation (October 2026), Shopify Admin APIs and Order MCP documentation for the role and transaction separation patterns.
