# Spec 037 — Agent 4 merchant MCP 16-family source/remote acceptance audit
Date: 2026-11-24 MYT. Agent 4 branch `feat/037-agent4-hosted-mcp-20261123`, draft PR #182 based on PR #177. This is **not** the Agent 5 canonical 19+ annotation register. Never use this audit to mark a family LIVE_ACCEPTED.

## Proven connections and scope
- **Remote authenticated:** connected `ilwir.echo` returned the sent string; `ilwir.admin_feature_flags(action=list)` returned 14 real rows. A31 `store_early_access_promo` was **present** and **enabled=false**, title "Member early-access marketing", owner message "Hidden by owner request until verified". No write or toggle was performed.
- **Remote broken duplicate:** `ilwirsports.echo` returned "The tool failed internally"; exact OAuth/registration/transport cause NOT established. Do not disconnect the working `ilwir`.
- Live public shopper discovery `/.well-known/ucp` and `/api/ucp/mcp` previously HTTP404 before deployment; merchant unauth `/mcp` returned 401. Agent 5 must deploy a reviewed exact commit and verify `tools/list` independently.
- All merchant write capabilities require the existing authenticated staff/owner gate, not a shopper identity; OAuth **per-family scope isolation remains unproven** (current `store_remote_health` describes ROLE_ONLY_CURRENTLY). `supabaseAdmin` is never offered as an unrestricted MCP query tool.

## Exact established tool names and source-derived descriptions, family-by-family

| Family | Existing tool names (registered source) | Actual operation / description | Strongest evidence; outstanding release condition |
|---|---|---|---|
| 1. Catalog products/variants | `admin_list_products`, `admin_get_product_detail`, `store_create_product_draft`, `store_update_product_draft`, `store_set_variants` | List/filter/detail; private draft; allowlisted preview/confirm patch; replace variants with staff checks | Private QA product+variant/metadata and audit previously **remote write verified** through ilwir; complete product types/public release and new code **not deployed** |
| 2. Inventory/reservations | `store_operations_health`, `store_set_variants` | Inspect sellability/stock health; propose variant inventory changes under approved workflow | QA zero-stock update/replay previously verified; reservations and actual concurrency/roles unaccepted |
| 3. Collections | `store_collection_drafts` | Bounded staff list, preview signed 15-min token, call existing `upsertCollection` to create **private** collection only; audit read-back | Source-tested; remote private create/versions/publish not accepted |
| 4. Bundles/gifts | `store_manage_marketing`, `store_manage_product_packages` | Manage authorized banners/bundles/volume offer definitions and product package links | Existing tool source, no complete gifted-stock quote/fulfillment acceptance |
| 5. Imports/extraction | `import_product_url_as_draft`, `store_create_product_from_json`, `store_get_import_status`, `store_retry_import` | Supplier URL/structured JSON private draft; inspect status/failure; approved bounded retry | Remote JSON preview and diagnostics verified; hosted extraction, licensing/media rehosting, durable retry unaccepted |
| 6. Pricing/promos | `store_manage_kit_prices`, `store_manage_promo_code` | Variant/package pricing or inactive promotional code; signed owner activation/pause confirmation | Remote inactive promo draft/audit accepted; live quote/checkout parity and financial proof outstanding |
| 7. Orders/fulfilment | `store_list_orders`, `store_get_order`, `store_update_order_status`, `store_refund_order` | Read order states; permissible pack/ship/deliver/cancel; protected refund preview/confirm | Read and entitlement/nonparcel negative tests; real fulfilment/refund provider acceptance blocked by Agent1 |
| 8. Customer support/CRM | `admin_get_user_profile_support_view`, `admin_update_user_profile_support` | Purpose-limited staff support profile access/mutation; never shopper directory | Source only; real role-negative, PII minimization and audit unaccepted |
| 9. Marketing/email | `admin_campaign_action`, `admin_send_promo_campaign`, `store_manage_marketing` | Campaign drafts/previews, scheduling/sending subject to explicit approval and unsubscribe policy | Authenticated campaign preview returned `requires_confirmation`; no bulk send or provider receipt accepted |
| 10. Store Brain | `admin_get_store_analytics` (input), dedicated Agent5 recommendation services pending | Ground analytics as input to owned decision/experiment workflow; no autonomous mass publication | No dedicated deployed remote Store Brain workflow; Agent5 dependency |
| 11. Analytics/finance | `admin_get_store_analytics`, `store_sales_report` | Store analytics and paid-order sales reads | Authenticated reads passed, but all-status gross is **not** captured merchandise GMV; Agent1/5 provider reconciliation unaccepted |
| 12. Marketplace channels/feeds | `admin_get_channel_feed_status`, `feed_preview_diff` | Diagnose feed state and preview catalog export differences | Remote feed read previously succeeded; XLSX and channel response receipts unaccepted |
| 13. Catalog publishing/rollback | `store_publish_product_with_confirmation`, `publish_product_page`, `save_product_draft` | Separate product activation from draft/preview/confirmed content release; typed ordered PDP sections, managed image/video, optimistic versioned draft, audit-backed rollback and idempotent replay | New source tests only; **not yet deployed**. Agent3 publication readiness/QA guard remains authority |
| 14. Payment readiness/settings | `admin_payments_health`, `admin_set_product_payment_rails`, `admin_set_store_duitnow_qr` | Read gateway state; preview signed product rail changes and verified DuitNow QR | Diagnostic reads only; sandbox/live webhook/provider acceptance and owner secret management unaccepted |
| 15. Shipping/tax/store settings | `store_manage_shipping_policy` and pre-existing store admin settings services | Staff shipping regions/rates preview/change using quoted backend rules, not client-side tax math | Source and admin reads only; checkout tax/shipping parity + approved writes unaccepted |
| 16. Operations/jobs/audit | `store_operations_health`, `store_remote_health`, `admin_get_recent_store_errors`, `list_product_audit_events` | Read health, role/connection state, errors and audit receipts; limit source names to actual tool inventory | Authenticated health and historical audit receipts passed. Independent PC-off transport, retry/dead letter and hosted queue unaccepted |

## Product page extension (source-only)
- **No duplicate MCP registry or business calculator.** Existing `save_product_draft` accepts `page_sections` (strict, max12, id/type/text/FAQ/approved image-ID/video) with private save/dry-run, stable UUID idempotency, owner & product snapshot binding. Array order is display order; text editing simply saves another private version. Existing `get_product_draft`, `list_product_drafts`, `restore_product_draft` read/restore snapshots.
- Existing `publish_product_page` now accepts `draft_id` or `rollback_audit_id`, reads draft and matches actor/product/version, validates managed image ownership, previews exact patch, issues an actor/source/reason/diff-bound 15-minute one-use token, and confirms via **existing** `previewMutation`/`confirmMutation` (`store_update_live_product`) + PostgreSQL `confirm_store_product_mutation` RLS/role/CAS/audit. Supports safe replay from previous audit and backward/forward readback. It **never** changes `is_active` or product status. The exact published PDP and admin preview reuse `ProductDetail` + additive `PdpCustomSections`; existing quote, variant selection, checkout, reviews and fixed five pillars remain untouched.
- Typed media references must be attached to product; no external iframe/script/media URLs in section payload. React escapes all product-authored text; video is the managed product video only.
- SQL review found product trigger records `store_audit_log.entity='products'` (plural), fixed rollback lookup accordingly.
- Source-only A31 `admin_feature_flags` enhanced: list supplies accurate A31 policy metadata, and preview/confirm provides its policy context, using existing token-backed admin write service. **A31 is already OFF live; did not change it.** Agent2 storefront feature gating code still needs Agent5 integration.
- No production migration was applied in this iteration; shopper `ucp_agent_carts` migration and hosted HMAC secret require Agent5 approval. See `agent4-ucp-source-evidence-20261124.md`.

## Release/acceptance checklist (applies independently to every family)
- [x] Source API identified and stable existing MCP tool names inventoried (16/16 family source only).
- [ ] All 16 families authorized for every intended role with real denied/approved test accounts.
- [ ] All 16 live authenticated remote reads tested and documented (read subcriteria only partially passed).
- [ ] All relevant scoped writes and versioned replay/denial tested through actual remote client.
- [ ] Audit receipts checked against production authoritative row states for each family.
- [ ] New PR head merged, hosted deployed and remote `tools/list` independently refreshed.
- [ ] Real laptop-off client acceptance with no local Windows runtime requirement.
- [ ] Verified provider-backed money/stock/refund/send/publication results.
- [ ] 16/16 LIVE_ACCEPTED. **Currently 0/16 fully production accepted.**

Agent5 must incorporate verified receipts into its canonical register after integration, not infer completion from this source ledger.
