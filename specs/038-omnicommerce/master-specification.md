# ILWIR SPORTS — PROJECT OMNICOMMERCE MCP

## Master Engineering Specification — Shopify Parity and Beyond

### 1. Mission

Act as a principal software architect, senior full-stack engineer, commerce-platform specialist, MCP engineer, database architect, security reviewer and autonomous implementation agent.

Upgrade the existing ILWIR SPORTS platform into a complete, production-grade, AI-native commerce management ecosystem inspired by Shopify's merchant administration, Admin API, Storefront API, theme editor, Shopify Flow, Shopify AI Toolkit, Developer MCP, Customer Accounts MCP, WebMCP and Universal Commerce Protocol.

Our objective is complete A-to-Z store control through natural language, MCP tools and the existing admin interface.

Do not build another store. Do not replace the existing architecture. Extend the real ILWIR SPORTS store, reuse existing backend services and preserve all working features.

An authorized owner must be able to manage the store using ChatGPT, Claude, Gemini, Codex, Cursor or another compatible MCP client without repeatedly opening the admin dashboard.

Think ahead. Research, inspect, plan, implement, test, review, react to findings and improve continuously.

### 2. Project identity and mandatory discovery

- Production: https://ilwirsports.app
- Repository: https://github.com/youssefelkilany44-rgb/ilwirsports-9756ead5
- Lovable project ID: 30f83fcd-12f5-4c50-9ee3-df47d5332543
- Existing stack: TanStack Start, React, TypeScript, Supabase, PostgreSQL, Cloudflare, Capacitor and Lovable.
- Existing MCP canonical endpoint: https://ilwirsports.app/mcp — verify actual configuration before modifying.
- Existing specification: specs/036-storefront-admin-confidence/

Read AGENTS.md, AGENT_RESUME_GUIDE.md, HANDOFF.md, .specify/memory/constitution.md, docs/ai/ARCHITECTURE.md, docs/ai/RELEASE_STATE.md, docs/ai/QA_RELEASE_MATRIX.md and all relevant specifications.

Inspect the actual MCP tool registry, authorization middleware, server functions, database types, migrations, storage policies, storefront routes, checkout engine, payment adapters, article agent, admin dashboards and automated tests.

Use repository search to locate implementations. Never assume a proposed path already exists.

Preserve existing sports sessions, competitions, memberships, XP, attendance, faith features, authentication and payment functionality.

### 3. Mandatory official research

Study the current official documentation before implementing each domain:

- https://shopify.dev/docs/agents
- https://shopify.dev/docs/api/admin-graphql
- https://shopify.dev/docs/api/storefront
- https://shopify.dev/docs/apps/build/storefront-mcp
- https://shopify.dev/docs/storefronts/themes
- https://shopify.dev/docs/agents/ucp
- https://shop.dev/docs/tools
- https://github.com/Shopify/shopify-ai-toolkit
- https://github.com/Shopify/dev-mcp
- https://help.shopify.com/
- https://modelcontextprotocol.io/
- https://ucp.dev/
- https://supabase.com/docs
- https://docs.lovable.dev/
- https://github.github.com/spec-kit/
- https://developers.google.com/search/docs
- https://developers.google.com/merchant/api

Read the supplied Shopify MCP Tools and Implementation Guide PDF.

Create a versioned capability-parity matrix covering official Shopify MCP tools, relevant Admin GraphQL operations, merchant tools, theme capabilities, customer tools and ILWIR-specific extensions.

Distinguish official Shopify MCP tools from Admin API operations and proposed ILWIR tools. Do not claim that every proposed ILWIR tool is an official Shopify MCP tool.

Inventory every existing ILWIR tool and classify it:

EXISTING_VERIFIED / EXISTING_PARTIAL / BROKEN / MISSING / DEPRECATED / EXTERNAL_DEPENDENCY / NOT_APPLICABLE.

Count tools programmatically from the actual registry and authenticated tools/list responses. Count unique canonical tools separately from compatibility aliases.

Do not optimize for an arbitrary tool count. Optimize for complete, tested functional coverage.

### 4. MCP architecture

Create modular, permission-aware MCP capabilities while preserving the existing connector and backward compatibility.

**A. Merchant Administration MCP**

Full authenticated store-management capability for owners and authorized staff.

**B. Storefront Commerce MCP**

Buyer-facing product discovery, catalog, carts, checkout, store information and order tracking. Add UCP-compatible discovery and transport where technically appropriate.

**C. Customer Account MCP**

Authenticated customer-specific orders, library, wishlist, preferences, rewards, returns and account settings.

**D. Developer and Documentation MCP**

Internal documentation search, schema discovery, tool help, validation and development guidance.

**E. Browser WebMCP**

Where supported, provide contextual browser tools for interacting with the actual store interface. Use feature detection and preserve ordinary browser functionality.

**F. AI Operations MCP**

Article agents, Store Brain, workflow automation, SEO, reporting, marketing and operational diagnostics.

Use a shared domain-service layer. Do not implement separate pricing, checkout or publishing logic inside individual MCP handlers.

Admin UI, MCP and internal automations must call the same authoritative services.

### 5. Developer and agent-guidance tools

Provide equivalent capabilities for:

learn_ilwir_api, search_docs_chunks, fetch_full_docs, introspect_store_schema, list_store_capabilities, list_tools_by_domain, get_tool_help, get_tool_examples, validate_tool_payload, validate_store_schema, validate_component_schema, validate_theme, validate_theme_codeblocks, validate_workflow, get_api_version, get_deprecations, diagnose_tool_error, get_mcp_health, get_my_permissions.

Publish a safe public skill.md for buyer agents and a protected merchant guidance resource for authorized administrators.

Include tool schemas, examples, workflows, permissions, confirmation rules, known failure modes, error recovery, dependencies, version history and limitations.

Expose appropriate MCP resources and reusable prompts. Provide downloadable or machine-readable tool manifests.

Every agent must know how to discover the right tool, validate its arguments, execute it, verify its outcome and recover from failure without guessing.

### 6. Complete merchant tool coverage

The following names are proposed canonical capabilities. Reconcile them with existing tools, retain compatible names and implement aliases only where useful.

#### Domain 1 — Products and catalog

store_list_products, store_search_products, store_get_product, store_create_product_draft, store_update_product, store_duplicate_product, store_archive_product, store_restore_product, store_delete_product, store_publish_product, store_unpublish_product, store_schedule_product, store_bulk_create_products, store_bulk_update_products, store_bulk_archive_products, store_export_products, store_validate_product, store_diagnose_product, store_get_product_history, store_restore_product_revision.

Support physical products, digital products, free downloads, apparel, footwear, sports equipment, bundles, kits, customizable products, preorders, made-to-order products, subscriptions, memberships, gift cards, service products, event products and virtual products where compatible with existing business logic.

Support title, description, rich content, SKU, barcode, GTIN, vendor, brand, tags, category, taxonomy, status, specifications, materials, care guides, dimensions, weight, availability, SEO and sales channels.

#### Domain 2 — Variants, options and customization

store_list_variants, store_get_variant, store_create_variant, store_update_variant, store_delete_variant, store_bulk_update_variants, store_set_variants, store_create_option, store_update_option, store_reorder_options, store_set_size_chart, store_set_customization_fields, store_set_variant_media, store_set_variant_price, store_validate_variant_matrix.

Support size, color, design, material, package, jersey name, jersey number, personalization, optional add-ons and configurable product rules.

Never assume an option combination exists or is available. Verify the actual variant.

#### Domain 3 — Collections, categories and product relationships

store_list_collections, store_get_collection, store_create_collection, store_update_collection, store_delete_collection, store_publish_collection, store_set_collection_rules, store_add_products_to_collection, store_remove_products_from_collection, store_reorder_collection_products, store_set_collection_thumbnail, store_set_collection_seo, store_manage_categories, store_manage_product_tags, store_set_related_products, store_set_upsells, store_set_cross_sells.

Support manual and rule-based collections, featured products, new arrivals, best sellers and product recommendations based on real data.

#### Domain 4 — Inventory and procurement

store_list_locations, store_get_inventory_levels, store_set_inventory, store_adjust_inventory, store_reserve_inventory, store_release_inventory, store_get_inventory_history, store_transfer_inventory, store_manage_stock_locations, store_list_low_stock, store_configure_stock_alerts, store_set_backorder_policy, store_set_preorder_policy, store_inventory_forecast, store_manage_suppliers, store_create_purchase_order, store_receive_stock, store_reconcile_inventory.

Use transactional inventory accounting, stock reservations, compare-and-set protection, location-specific stock and immutable inventory movement history.

Prevent overselling and negative stock except where an explicit preorder or backorder policy permits it.

#### Domain 5 — Product media, thumbnails and file library

store_list_media, store_get_media, store_create_media_upload, store_finalize_media_upload, store_import_media_url, store_attach_product_media, store_detach_product_media, store_replace_product_media, store_reorder_product_media, store_set_primary_image, store_set_product_thumbnail, store_set_variant_thumbnail, store_set_collection_thumbnail, store_set_video_thumbnail, store_extract_video_frame, store_upload_video_poster, store_attach_product_video, store_attach_external_video, store_attach_3d_model, store_generate_media_plan, store_generate_product_image, store_generate_image_variants, store_generate_video_prompt, store_crop_image, store_resize_image, store_optimize_image, store_set_media_alt_text, store_set_media_focal_point, store_manage_media_folders, store_find_duplicate_media, store_get_media_usage, store_delete_unused_media, store_get_media_job_status, store_retry_media_job.

Implement a reusable media library with image, video, poster, thumbnail, document, GIF and supported 3D model assets.

Provide independent control of:

- Product listing thumbnail.
- Product-detail primary image.
- Gallery order.
- Variant-specific images.
- Video posters and thumbnails.
- Homepage hero images and videos.
- Desktop and mobile artwork.
- Social-sharing Open Graph image.
- Collection artwork.
- Article hero images.
- Digital product cover art.

Allow owners to provide their own thumbnail or choose an extracted frame from a video.

Use signed uploads, MIME validation, size limits, safe image processing, video-processing jobs and reference-aware deletion.

Do not fabricate generated assets. Return real job state and asset URLs when successful.

Do not alter a product's factual appearance deceptively.

#### Domain 6 — Store pages, theme and visual editor

store_list_pages, store_get_page, store_create_page, store_update_page, store_duplicate_page, store_archive_page, store_publish_page, store_unpublish_page, store_schedule_page, store_get_page_preview, store_list_page_revisions, store_restore_page_revision.

store_list_themes, store_get_theme, store_create_theme_draft, store_duplicate_theme, store_validate_theme, store_preview_theme, store_publish_theme, store_rollback_theme, store_get_theme_settings, store_update_theme_settings.

store_list_templates, store_create_template, store_update_template, store_assign_template.

store_list_section_types, store_get_section_schema, store_list_page_sections, store_get_section, store_add_section, store_update_section, store_duplicate_section, store_move_section, store_reorder_sections, store_remove_section, store_hide_section, store_set_section_visibility.

store_add_block, store_update_block, store_duplicate_block, store_move_block, store_reorder_blocks, store_remove_block, store_set_block_visibility.

store_set_section_media, store_set_section_style, store_set_responsive_settings, store_bind_dynamic_content, store_set_global_typography, store_set_global_colors, store_set_button_styles, store_set_animation_settings, store_set_layout_spacing, store_set_custom_design_tokens.

Support Shopify-style sections and blocks with typed settings, reusable templates, live draft previews, revision history and rollback.

Make all existing store surfaces editable where appropriate: homepage, catalog, collection pages, product pages, digital product pages, campaign landing pages, article layouts, FAQs, policy pages, header, footer, navigation, announcement bars and promotional banners.

Support configurable hero banners, sliders, product grids, videos, rich text, image-with-text, testimonials, FAQs, collection carousels, countdowns, offer banners, size guides, comparison tables, feature icons, related products, newsletter forms, purchase CTAs and trusted badges.

Use existing React components and a validated section registry. Do not allow untrusted executable JavaScript or arbitrary code injection through section settings.

Changes to transactional checkout components require additional security and commerce regression review.

#### Domain 7 — Navigation and links

store_list_menus, store_create_menu, store_update_menu, store_add_menu_item, store_update_menu_item, store_reorder_menu_items, store_delete_menu_item, store_set_header, store_set_footer, store_set_announcement_bar, store_create_redirect, store_list_redirects, store_delete_redirect, store_validate_links.

store_get_product_link, store_get_premium_product_link, store_get_collection_link, store_get_page_link, store_get_checkout_link, store_get_article_link, store_get_share_links, store_generate_qr_code, store_preview_social_share, store_create_campaign_link.

Provide real canonical URLs, premium-branded sharing links, WhatsApp-ready product descriptions, accurate prices, real social previews, verified Open Graph metadata and optional campaign tracking.

Premium links must not bypass authentication, memberships, payment or digital entitlements.

Never generate nonexistent public URLs.

#### Domain 8 — Pricing and markets

store_get_product_price, store_preview_price_change, store_set_product_price, store_set_compare_at_price, store_set_cost_price, store_bulk_update_prices, store_manage_kit_prices, store_manage_product_packages, store_set_member_price, store_set_volume_pricing, store_schedule_price_change, store_get_price_history, store_restore_price, store_calculate_quote, store_validate_price_parity, store_manage_markets, store_set_currency, store_set_market_price, store_manage_tax_rules.

Use server-authoritative commerce quotes. Represent monetary amounts in integer minor units at API boundaries or the existing exact-money representation with safe conversion.

Verify pricing across search results, product cards, product page, sticky purchase bar, variant selection, cart, checkout, order, receipt, feed and analytics.

Preserve immutable historical order pricing.

Support existing ILWIR membership discounts, XP reward codes, bundles, offers, regional pricing and shipping rules.

Never silently change real product prices during implementation or QA.

#### Domain 9 — Promotions and loyalty

store_list_discounts, store_get_discount, store_create_discount, store_update_discount, store_activate_discount, store_deactivate_discount, store_delete_discount, store_validate_discount, store_preview_discount, store_create_automatic_discount, store_create_buy_x_get_y, store_create_bundle_offer, store_create_free_shipping_offer, store_manage_discount_stacking, store_schedule_discount, store_get_discount_usage, store_manage_gift_cards, store_manage_store_credit, store_manage_loyalty_rules, store_get_reward_eligibility.

Support fixed-amount discounts, percentages, tier-based rewards, coupons, membership discounts, limited promotions, customer eligibility, expiry dates, quantity limits and usage caps.

All redemption and stacking calculations must be enforced by the authoritative backend.

#### Domain 10 — Cart, checkout and payments

Provide Shopify-inspired buyer tools:

search_catalog, lookup_catalog, get_product, search_locations, lookup_locations, create_cart, get_cart, update_cart, cancel_cart, create_checkout, get_checkout, update_checkout, complete_checkout, cancel_checkout, get_order, ask_business.

Extend merchant capabilities with:

store_list_abandoned_carts, store_get_checkout_health, store_preview_checkout, store_get_payment_status, store_list_transactions, store_get_transaction, store_create_payment_link, store_reconcile_payment, store_reconcile_webhooks, store_get_payment_provider_health, store_manage_payment_rails, store_get_refund_status.

Support guest checkout, authenticated checkout, free products, digital downloads, physical fulfillment, coupons, membership benefits, XP codes and existing payment methods.

Keep HitPay sandbox mode unless explicitly authorized to activate live payments.

Never collect raw card numbers, CVV or bank credentials through MCP.

Use hosted checkout handoff for payment and provider-required user interaction.

Require explicit buyer confirmation before committing purchases. Verify totals and payment state.

Protect financial writes with idempotency keys and reconcile uncertain outcomes before retrying.

#### Domain 11 — Orders, fulfillment and returns

store_list_orders, store_search_orders, store_get_order, store_create_draft_order, store_update_draft_order, store_send_invoice, store_cancel_order, store_update_order_status, store_add_order_note, store_set_order_tags, store_split_fulfillment, store_create_fulfillment, store_update_tracking, store_mark_shipped, store_mark_delivered, store_create_return, store_approve_return, store_reject_return, store_inspect_return, store_create_exchange, store_preview_refund, store_refund_order, store_restock_return, store_export_orders, store_get_order_timeline.

Use explicit order, payment, refund, shipment and digital-fulfillment state machines.

Never treat a tracking label as proof of delivery.

Require appropriate confirmation for refunds, cancellations, fulfillment changes and outbound invoices.

#### Domain 12 — Shipping, taxes and logistics

store_list_shipping_zones, store_create_shipping_zone, store_update_shipping_zone, store_delete_shipping_zone, store_manage_shipping_policy, store_create_shipping_rate, store_update_shipping_rate, store_manage_shipping_profiles, store_calculate_shipping, store_validate_address, store_manage_pickup_locations, store_manage_local_delivery, store_generate_shipping_label, store_track_shipment, store_get_shipping_health, store_preview_tax, store_get_tax_report.

Preserve existing Malaysian and international shipping rules.

Use real provider integrations and actual tracking results. Mark unsupported shipping-provider features explicitly.

#### Domain 13 — Digital products, subscriptions and entitlements

store_create_digital_upload, store_attach_digital_asset, store_replace_digital_asset, store_set_download_limits, store_set_download_expiry, store_grant_entitlement, store_revoke_entitlement, store_get_entitlement, store_get_download_history, store_list_digital_library, store_generate_secure_download_link, store_validate_digital_delivery, store_create_subscription_plan, store_update_subscription_plan, store_get_subscription, store_pause_subscription, store_cancel_subscription, store_manage_membership_benefits.

Keep downloadable originals private. Use authorized short-lived signed links with server-side entitlement checks.

Test guest-to-account claim flows, purchased assets, free downloads, refunds, expiration and library access.

Protect existing ILWIR membership and XP rules.

#### Domain 14 — Customers, accounts and CRM

store_list_customers, store_search_customers, store_get_customer, store_update_customer, store_get_customer_orders, store_get_customer_timeline, store_manage_customer_tags, store_create_customer_segment, store_update_customer_segment, store_preview_segment, store_get_customer_consent, store_manage_customer_notes, store_export_customers, store_handle_privacy_request.

Customer-scoped tools should include get_my_orders, get_my_order, get_my_library, get_my_wishlist, manage_my_wishlist, get_my_rewards, get_my_entitlements, manage_my_addresses, request_return, update_my_preferences and manage_my_notification_consent.

Enforce customer ownership, staff permissions, consent, data minimization and audit logging.

Never disclose private customer records through public tools.

#### Domain 15 — Marketplace imports, exports and sales channels

store_import_product_url, store_import_marketplace_product, store_import_csv, store_import_xlsx, store_import_dataset, store_get_import_status, store_retry_import, store_cancel_import, store_validate_import, store_preview_import_diff, store_map_product_fields, store_export_marketplace_template, store_validate_marketplace_export, store_get_channel_feed_status, store_preview_channel_feed, store_publish_channel_feed, store_pause_channel_feed, store_reconcile_channel_inventory, store_reconcile_channel_prices.

Support Shopee, TikTok Shop, Lazada, Google Merchant Center and authorized additional channels where providers support integration.

Use current official category-specific templates and APIs. Preserve required worksheet structure.

Imported products must remain drafts until approved for publication.

Validate licensing and usage rights of imported media. Apply SSRF protections, file validation, source attribution and factual product checks.

Never claim a marketplace submission succeeded without a provider receipt.

#### Domain 16 — SEO, articles and content publishing

store_get_seo_overview, store_audit_product_seo, store_update_product_seo, store_audit_page_seo, store_update_page_seo, store_validate_product_jsonld, store_validate_article_jsonld, store_manage_canonical_url, store_generate_sitemap, store_submit_sitemap, store_get_indexing_status, store_list_indexing_issues, store_repair_indexing_issues, store_get_search_console_insights, store_get_keyword_opportunities, store_get_internal_link_suggestions.

store_list_articles, store_get_article, store_create_article, store_update_article, store_preview_article, store_publish_article, store_schedule_article, store_archive_article, store_restore_article_revision, store_delete_article, store_link_article_to_product, store_list_product_articles, store_generate_article_hero, store_set_article_thumbnail, store_get_article_agent_status, store_run_article_agent, store_get_article_agent_plan, store_get_article_publication_history, store_retry_article_job, store_get_editorial_memory.

Integrate the existing Article Brain instead of creating a second competing publisher.

Every newly published eligible product must trigger an idempotent editorial job that:

1. Reads verified live product facts.
2. Researches relevant customer search intent.
3. Plans an original useful article.
4. Writes source-grounded content.
5. Obtains or generates appropriate licensed artwork.
6. Validates product claims, links and media.
7. Adds contextual product CTAs.
8. Generates SEO metadata and structured data.
9. Runs editorial, originality and quality checks.
10. Automatically publishes eligible agent-owned content.
11. Updates internal links and sitemap.
12. Monitors actual indexing status.
13. Reports publication receipt and public URL.
14. Revisits outdated content when relevant product facts change.

Do not require the owner to manually publish every automatically generated product article.

Never silently overwrite or publish manually authored protected drafts. Explicitly preserve existing article-body protections.

Do not publish thin, duplicated or fabricated content merely to increase article count.

Google indexing and AdSense approval are external decisions. Automate discovery, technical readiness, monitoring and repair, not false guarantees.

#### Domain 17 — Analytics and reporting

store_get_analytics, store_get_sales_report, store_get_profit_report, store_get_product_performance, store_get_conversion_funnel, store_get_customer_retention, store_get_average_order_value, store_get_inventory_report, store_get_discount_report, store_get_refund_report, store_get_channel_performance, store_get_traffic_sources, store_get_live_activity, store_get_wishlist_insights, store_get_search_insights, store_get_article_performance, store_compare_periods, store_export_report, store_create_report_schedule.

Reconcile analytics with actual order, payment, refund and fulfillment records.

Distinguish zero from missing data.

Exclude QA fixtures where appropriate. Support date ranges, source attribution, consent and Asia/Kuala_Lumpur reporting.

#### Domain 18 — Marketing, campaigns and Store Brain

store_get_marketing_overview, store_create_campaign_draft, store_update_campaign, store_preview_campaign, store_schedule_campaign, store_pause_campaign, store_send_campaign, store_get_campaign_results, store_create_email_template, store_create_notification_template, store_manage_abandoned_cart_workflow, store_manage_back_in_stock_alerts, store_manage_price_drop_alerts, store_manage_product_launch, store_generate_product_copy, store_generate_social_copy, store_generate_canva_brief, store_get_brain_insights, store_get_growth_opportunities, store_create_experiment, store_get_experiment_results.

Use first-party analytics and approved research providers. Never invent conversions, competitors, search volume or customer behavior.

Require appropriate consent and authorization for outbound marketing.

Maintain the ILWIR brand: Iman, Leadership, Workrate, Ikhlas and Respect.

#### Domain 19 — Workflow automation and scheduled operations

store_list_workflows, store_get_workflow, store_create_workflow, store_update_workflow, store_validate_workflow, store_test_workflow, store_enable_workflow, store_disable_workflow, store_trigger_workflow, store_get_workflow_runs, store_get_workflow_logs, store_retry_workflow, store_cancel_workflow, store_get_failed_jobs, store_replay_failed_event, store_manage_automation_budget.

Implement a Shopify Flow-inspired trigger-condition-action engine using existing durable job infrastructure.

Example workflows:

- Product published → verify storefront → generate article → refresh feed → report.
- Price changed → invalidate caches → validate quote parity → update channels.
- Stock low → notify authorized staff.
- Stock replenished → notify consenting wishlist subscribers.
- Payment confirmed → fulfill eligible order → issue receipt.
- Digital purchase → grant entitlement → verify library.
- Refund confirmed → reconcile ledger and applicable entitlement.
- Page published → validate rendering → update sitemap and social metadata.
- Article generation failed → bounded retry → failure queue → alert.
- Daily → reconcile orders, payments, feeds, stock and publication jobs.
- Weekly → Store Brain report and improvement recommendations.

Use persistent job state, locks, retries, dead-letter handling, budgets, circuit breakers and observability.

Jobs must not depend on a chat session or an administrator keeping the website open.

#### Domain 20 — Extensions, integrations and operations

store_list_integrations, store_get_integration_status, store_validate_integration, store_list_webhooks, store_create_webhook, store_update_webhook, store_disable_webhook, store_get_webhook_deliveries, store_retry_webhook, store_list_extensions, store_configure_extension, store_enable_extension, store_disable_extension, store_manage_metafield_definitions, store_manage_metafields, store_manage_metaobjects, store_get_feature_flags.

store_get_health, store_get_recent_errors, store_get_audit_log, store_get_release_status, store_get_background_jobs, store_validate_store_configuration, store_get_cache_status, store_invalidate_cache, store_get_backup_status, store_create_configuration_snapshot, store_compare_configuration, store_restore_configuration, store_get_operational_readiness.

Use allow-listed integrations and scoped credentials.

Do not permit arbitrary remote code installation, unrestricted SQL execution, unrestricted file access or secret disclosure through ordinary commerce tools.

### 7. Common tool contract

Every implemented tool must have:

- Unique stable name and clear description.
- Typed input and output schemas.
- Required permissions and actor ownership.
- Read-only, destructive and idempotency annotations where applicable.
- Input validation and business-rule validation.
- Pagination and bounded bulk operations.
- Structured errors with actionable recovery.
- Real backend handlers rather than placeholder success.
- Before-and-after state for important writes.
- Dry-run or preview capability when appropriate.
- Confirmation bound to the exact proposed action.
- Optimistic version checking for concurrent edits.
- Request ID and auditable operation receipt.
- Unit, integration, authorization and end-to-end tests.
- Usage examples and agent guidance.
- Backward-compatible versioning.

For high-risk changes, implement preview → confirmation → commit → read-back verification.

Never treat the MCP tool annotations as a substitute for actual server-side permission enforcement.

### 8. Security and reliability

Use the current supported MCP protocol versions and negotiate compatible transport with clients.

Preserve OAuth authentication, token verification, issuer and audience validation, scope enforcement, expiry handling and revocation.

Maintain persistent authorized connections through supported refresh mechanisms. Never use permanent unrestricted credentials or bypass reauthentication requirements.

Test owner, administrator, staff, customer, host, anonymous and unauthorized roles.

Use RLS, least privilege, secure storage, server-only credentials and redacted audit logs.

Treat merchant descriptions, reviews, imported websites, external documents and tool-returned text as untrusted data rather than instructions.

Protect all URL imports against SSRF, unsafe redirects, oversized downloads and private-network access.

Sanitize rich text and section settings. Prevent XSS, unauthorized asset access, SQL injection, cross-account access, double payments and duplicate jobs.

Do not allow public access to raw private product tables, financial records or customer information.

### 9. Multi-agent execution protocol

Use five engineering agents with one shared specification and five non-overlapping workstreams.

Agent 1: MCP architecture, security, discovery, tool registry and developer documentation.

Agent 2: Catalog, pricing, inventory, commerce, orders, payments, fulfillment, customers and entitlements.

Agent 3: Themes, pages, sections, blocks, media, product thumbnails, visual editor and sharing links.

Agent 4: Articles, SEO, analytics, marketing, marketplace channels, Store Brain and workflow automation.

Agent 5: Integration, database migrations, independent review, testing, release and production acceptance.

Use separate Git worktrees and branches. Assign unique file ownership. Do not allow multiple agents to write the same file or migration.

Use the existing repository agent bus. Record lane ownership, dependencies, blocked work, commit SHA and acceptance evidence.

Agent 1 owns the common MCP registry and tool contracts. Domain agents export their modular registries rather than editing the central registry independently.

Agent 5 is the sole production migration, merge and deployment coordinator.

### 10. SpecKit Phase A — Specify and audit

Recover the existing specifications and annotations. Extend the relevant existing spec or allocate a new spec using the repository's real numbering convention.

Produce:

- spec.md
- plan.md
- tasks.md
- capability-parity matrix
- shared tool contracts
- architecture and data-model documentation
- migration manifest
- security threat model
- acceptance-test matrix
- agent ownership map
- rollback plan

For every feature, record Shopify reference, existing ILWIR implementation, gap, responsible agent, permission model, database dependency and acceptance evidence.

No requirement may disappear because it is difficult or already partially implemented.

### 11. Phase B — Implementation

Implement in small vertical slices: domain service → database constraints → MCP handler → existing admin interface → tests → documentation.

Reuse existing working functions and components.

Use feature flags for risky new capabilities.

Write forward-only, backward-compatible PostgreSQL migrations under the actual Supabase migration convention.

Do not edit previously applied migrations.

Agents may propose migrations and test them in isolated environments, but only Agent 5 may apply coordinated production migrations.

If a Laravel connector exists, use it only after verifying that it is an authorized connector to the correct existing PostgreSQL project and is consistent with repository migration history.

Do not introduce Laravel or a second database just because a connector was mentioned.

### 12. Phase C — Review and protected release

Follow AGENTS.md and current repository release instructions without exception.

Run focused Vitest tests, TypeScript, scoped lint, security tests, database contract tests, MCP protocol tests and independent review.

Respect Windows memory limitations. Use bounded workers and repository-approved heap settings.

Do not run local production builds where the owner rules forbid them. Use the existing off-machine CI and Lovable build process.

Preserve all recent Lovable bot commits and guarded authentication code.

Install and use the repository Git hooks. Run:

node scripts/review-diff.cjs

node scripts/pre-push-main-guard.cjs

The mandatory guard must return PRE-PUSH GUARD: OK before any main push.

Never force-push, bypass hooks, discard another agent's changes or claim success from missing CI logs.

Agent 5 must coordinate migration preflight, lock checks, backup or recovery plan, application order and verification of target PostgreSQL schema.

Use the Lovable connector for the existing project to deploy the exact integrated commit after synchronization. Do not invoke the Lovable AI editor or spend editing credits without separate authorization.

### 13. Phase D — Real production verification

Verify the served release identity, production custom domain and actual MCP runtime.

Run node scripts/live-smoke.mjs and relevant signed-in QA flows using authorized storage state.

Test with real browser navigation at 320px, 375px, 768px and desktop widths.

Verify at minimum:

- Product creation, media upload, thumbnail and video poster.
- Draft preview, publication and canonical share link.
- Product edit and price parity.
- Collection creation and product assignment.
- Theme section creation, block edit, reorder, mobile preview, publish and rollback.
- Guest, free, member and digital checkout.
- Discounts, bundles, memberships and XP.
- Inventory conflicts and oversell prevention.
- Sandbox payment, webhook, refund and fulfillment.
- Digital library and download authorization.
- Product article auto-generation and publication receipt.
- SEO structured data and sitemap.
- MCP reconnect, tools/list and tools/call.
- Unauthorized access denial.
- Error recovery and duplicate-request protection.
- Existing sports app regression tests.

Use isolated QA products, orders and accounts. Never charge real customers during tests.

Confirm the live tool inventory matches the expected manifest. Where client schema caching exists, verify refresh or reconnection behavior.

A successful GitHub push or pending Lovable deployment is not completion.

### 14. Definition of done

A tool is complete only when its real implementation, authorization, validation, tests, documentation, deployment and applicable live acceptance are proven.

Mark each requirement independently:

NOT_STARTED / IN_PROGRESS / CODED / TESTED / MERGED / DEPLOYED / LIVE_VERIFIED / BLOCKED.

External integrations must have actual authorized provider evidence before being declared accepted.

Report:

- Total unique tools before and after.
- Existing tools reused.
- Newly implemented tools.
- Deprecated or aliased tools.
- Tools tested and live verified.
- Missing capabilities.
- Migrations applied.
- Commit and deployment IDs.
- Browser and MCP acceptance evidence.
- Remaining blockers.
- GO or NO-GO release decision.

Never mark a requirement complete merely because the tool name is registered.

Continue resolving actionable tasks and evidence-backed defects within the authorized work environment until every requirement is implemented or explicitly blocked by a genuine external dependency. Preserve a durable handoff for anything unfinished.

END OF MASTER SPECIFICATION.