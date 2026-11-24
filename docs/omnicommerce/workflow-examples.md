# Agent-facing workflow examples (source names; verify actual tools/list)
These examples are procedural; they do **not** execute writes. Discover required input fields from the connected tool schema rather than copying invented identifiers or financial values.

## 1. Product creation
Use `admin_list_products` to find duplicates → `store_create_product_draft` with an inactive draft using actual product/variant fields → `get_product_draft` to verify the draft and its stock/price. Do not publish until approved. For a URL import, use `import_product_url_as_draft` and inspect the private import report, provenance and rights before editing.

## 2. Product image / thumbnail
Use `ilwir_generate_product_media_plan` as a non-publishing proposal → check ownership/license, thumbnail dimensions and alt copy → preview via `store_manage_product_media` or `attach_product_media_with_confirmation` → approve token and verify the audit/readback. Never infer image ownership from a source URL.

## 3. Page/section editing
Use `draft_edit_store_section` or `save_product_draft` for versioned drafts; inspect mobile/private preview, quote impact, and unpublished status → `publish_product_page` only after explicit authorized confirmation; check released storefront state, not only tool success.

## 4. Price, shipping, membership and checkout
Use `store_manage_kit_prices` and `store_manage_shipping_policy` for authorized previews, then canonical checkout quote. Keep MY shipping, foreign rates, applicable membership tiers and promos consistent with the real server quote. Display zero shipping only if server says free; never count abandoned/sandbox/unclassified orders as captured live revenue. Verify signed HitPay status and immutable refund ledger before receipt or fulfilment.

## 5. Admin analytics / refunds
Read `admin_payments_health` (configured credentials ≠ settlement verified) and `store_sales_report`; require complete atomic snapshot, captured provider mode, merchandise lines and verified refunds. A refund requires a separate authorized, idempotent operation. Never retry blindly after timeout.

## 6. Errors / reconnect
Call `omni_get_error_playbook` by code. Use real `tools/list` to inspect current parameters and `omni_discover_capabilities` for role-scoped guidance. On OAuth expiry, reconnect to the canonical resource with proper issuer; never paste access tokens into tool arguments or use a different host to dodge auth.

## 7. Buyer-only
Public `/.well-known/ucp` → buyer `/api/ucp/mcp` if supported and deployed → catalog, quote, cart, hosted HitPay handoff, signed provider event, own order receipt. Do not mix merchant administrative and buyer tool namespaces.
