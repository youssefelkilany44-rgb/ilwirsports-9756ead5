# Spec 019 recon — Store via MCP (store-mcp-recon, 2026-10-09)
Repo: D:/app/ilwirsports2/_codex_work/phase-c-0929 (read-only research; no repo files modified)

## A) PRODUCT TYPES
Kind enum: `CATALOGUE_KINDS = physical | power_up | digital_download | external_link` (src/lib/product-capabilities.ts:113); DB CHECK products_product_kind_check widened in supabase/migrations/20261003100000_omni_store_capabilities.sql:83. `products.product_kind` is `string` in types.ts:69390+ block.
Free is NOT a kind: `billing_model` in (free|one_time|subscription) (product-capabilities.ts:67). Other atoms: fulfillment_type, delivery_method, inventory_policy, payment_policy, free_claim_limit, download_limit, external_url (products Row).
KIND_DEFAULTS product-capabilities.ts:134-151.

MCP create:
- store_create_product_draft (store-create-product-draft.ts:18-19): product_kind all 4 kinds; billing_model one_time|free; NO external_url, NO metadata (power_up multiplier/duration), NO delivery/fulfillment atoms, NO subscription.
- store_create_product_from_json (store-create-product-from-json.ts:69,111-118): kind (productKindSchema) but drops billing_model, external_url, metadata → cannot create a FREE or EXTERNAL-LINK product completely in one call.
- store_update_product_draft (store-update-product-draft.ts:13-16): patch = z.record(any) → updateProductDraft (product-authority.server.ts:160) strips only PROTECTED/VISIBILITY keys (:43-51) → can set billing_model/external_url/metadata.power_up post-hoc (loose, unvalidated).
- store_attach_digital_asset (file_url) → attachDigitalAsset (product-authority.server.ts:254) → product_digital_assets.
- Publish readiness per kind: evaluatePublishReadiness src/lib/store-product-truth.ts:215-284 (physical needs variants+stock policy; digital needs current asset; external needs https external_url; free requires price 0 :245).

| Kind | MCP create | Free(0) | Paid | Checkout path | PDP |
|---|---|---|---|---|---|
| physical paid | EXISTS | n/a | EXISTS (HitPay, commerce-payment.server.ts startQuotedStorePayment:36) | EXISTS | EXISTS |
| physical FREE claim | PARTIAL (billing_model only via store_create_product_draft or patch) | EXISTS claim_free_product RPC (migr 20261003102000:77), free-claim.functions.ts:147-180 requires address | – | EXISTS | EXISTS FreeClaimField ProductDetail.tsx:68,315-321,1030 |
| digital_download paid | EXISTS + attach asset | – | EXISTS: grant_product_entitlements_for_order trigger on paid (migr 20261003101000:139,206) → product_entitlements; signed URL digital-delivery.server.ts:115 authorizeDownload | EXISTS | EXISTS isDigitalDownload :311 |
| digital_download FREE | PARTIAL (as above) | EXISTS (claim RPC PERFORMs grant :219) | – | EXISTS | EXISTS |
| external_link | PARTIAL: kind settable, external_url only via untyped patch | n/a | link-out only (payment none) | N/A by design | EXISTS link-out CTA :312-314,1755 |
| power_up (boost) | PARTIAL: kind settable; metadata.power_up.{multiplier,duration_hours} only via untyped patch; read by activate_xp_boosts_for_order (migr 20260708195642:93-102) & PowerUpRail.tsx:119 | FREE power_up: claim RPC does NOT call activate_xp_boosts (grep count 0) and boost trigger is AFTER UPDATE OF status while claim INSERTs as 'paid' → free boost grants NOTHING (BROKEN) | EXISTS paid | quote maps non-physical to "power_up" line (commerce-quote.server.ts:17-24) | EXISTS PowerUpRail |
| membership/subscription product | ABSENT as product kind. billing_model 'subscription' declared but no kind/checkout path (negative grep "subscription" in src/lib → only support-quick-actions). Memberships live in separate membership_tiers / memberships / membership_provider_subscriptions tables (types.ts:4780,4822,4733); no MCP tool creates tiers (grep membership_tiers in mcp/tools = 0) | – | – | separate membership checkout | separate |

## B) PUBLISH / UNPUBLISH
- store_publish_product_with_confirmation (store-publish-product-with-confirmation.ts): 2-step HMAC token (_store-publish-confirm.ts issue:25/verify:36, 15-min, fingerprint stale check) → product-authority publishProduct (:328) → evaluatePublishReadiness + RPC publish_product_atomic (migr 20261003103000_publish_visibility.sql: is_active/status/catalog_visible together). Optional apply_draft_id field_patch from product_ai_drafts (:120-135). NO article/SEO/notify hook after publish.
- store_set_product_active (mode unpublish|archive, confirm) → unpublishProduct (:358, RPC unpublish_product_atomic) or archivePatch; THEN syncProductArticleVisibility(slug,false) (store-set-product-active.ts:95-98) → store article → draft. EXISTS.
- store_bulk_update_products → storeBulkUpdateProducts (store-order-ops.server.ts:460) → authority publishProduct/unpublishProduct (:541-542). NO article sync (grep article = 0).
- LEGACY publish_product_with_confirmation (publish-product-with-confirmation.ts:84-88) still REGISTERED (mcp/index.ts:169): plain .update({is_active:true,status:'published'}) — bypasses authority RPC, doesn't set catalog_visible, uses validateProductCatalogTruth (no per-kind asset/url checks). DUPLICATE/BYPASS.
- publish_product_page (publish-product-page.ts) copies product_seo_drafts faq/pillars → products.faq/pillars; does not publish.
- Scheduled: process_scheduled_store_publishes (migr 20260514065921:15-17) sets ONLY status='published' (not is_active/catalog_visible), no readiness, no article hook. cron 'process_scheduled_store_publishes' scheduled (20260514063403:151).
- _store-catalog-guard.ts:14-19 blocks generic admin writes to store catalog tables.
- Admin UI save path (admin.functions.ts:1432-1455) DOES call maybeAutoDraftProductArticle + syncProductArticleVisibility — MCP publish path does not.

## C) SEO / GEO / AEO
- Product SEO storage: products.metadata.{seo_title, seo_description, seo_keywords} (no dedicated columns); products.faq (Json), products.pillars (Json) columns; product_seo_drafts table (admin-only drafts of faq/pillars).
- MCP writers: store_update_live_product SEO_KEYS (store-update-live-product.ts:17,49-51,78-81) — manual values only; store_bulk_update_products tags_add → metadata.seo_keywords (store-order-ops.server.ts:489-492); publish_product_page copies product_seo_drafts → faq/pillars.
- Generators (DRAFT-ONLY, never on publish): ilwir_generate_product_page_draft (MCP, "never saved", ILWIR_PILLARS fallback :52-53); generateProductContent (product-import.functions.ts:684, AI gateway, seo_title/description + FAQ + pillar copy "Pillars: Iman · Leadership · Workrate · Ikhlas · Respect" :434) — admin UI only (-product-dialog.tsx:83), NOT exposed via MCP.
- Render: PDP head buildProductMeta (src/routes/_tabs.product.$slug.tsx:10-30) — fallback title/description HARDCODED "Muslim Football & Futsal Kit — … Sizes XS–6XL" for EVERY product incl. digital/external/power_up (BROKEN for non-apparel). JSON-LD graph Product + AggregateOffer + AggregateRating + BreadcrumbList + FAQPage (:160-331) — not kind-aware (no isAccessibleForFree / digital / link-out), no GEO fields (no areaServed/shippingDetails/eligibleRegion; grep 0).
- validate_product_jsonld (validate-product-jsonld.ts) = validator of supplied JSON/HTML only.
- AEO: public/llms.txt STATIC (57 lines; names one product /product/ilwir-obsidian-energy :31, 5 pillars :41). No dynamic llms.txt route (grep llms in src/routes = 0). Sitemap: sitemap-products[.]xml.ts reads store_public_products view (auto).
- 5 pillars defined in 3 places: CANONICAL_PILLAR_KEYS store-product-truth.ts:3, ILWIR_PILLARS ilwir-store-brand.ts:1, PRODUCT_ARTICLE_PILLARS product-article.functions.ts:30; PDP DEFAULT_PILLARS ProductDetail.tsx:172.
- AUTO-ON-PUBLISH SEO/GEO/AEO: ABSENT.

## D) ARTICLES
- DB-backed `articles` table (types.ts:472: slug,title,excerpt,body_md,faq,seo_title,meta_description,hero_url,sport_slug,status,published_at,featured,country_code,city). NO product_id FK (product link = sport_slug='store' + body_md ILIKE '%/product/<slug>%').
- Routes: /blog/$slug (DB via getPublicArticle, admin-articles.functions.ts) + ~16 static blog.*.tsx routes; STATIC_BLOG_ENTRIES src/lib/sitemap-shared.ts:105; sitemap-articles[.]xml.ts (status='published'); article kind store vs hub src/lib/article-kind.ts:18-25 (store articles exempt geography checks).
- Product→article generator: src/lib/product-article.functions.ts — generateProductArticleDraft (:324, admin UI only admin.store.products.tsx:53); maybeAutoDraftProductArticle (:342) gated OFF unless env ILWIR_AUTO_PRODUCT_ARTICLE=1 + LOVABLE_API_KEY, inserts status='draft' (never publishes); syncProductArticleVisibility (:403) flips draft<->published by ILIKE match.
- Callers: admin.functions.ts:1436 (auto-draft on admin publish) and :1451 (sync); store-set-product-active.ts:97 (unpublish sync). NOT called by store_publish_product_with_confirmation, bulk update, scheduled publish, or product-authority. Republish via sync only re-publishes articles that were previously published-then-drafted… actually it publishes ANY draft store article linking the PDP (incl. never-reviewed AI drafts) — only on admin save path.
- Article readiness gate buildReadinessReport admin-articles.functions.ts:447, score>=80 to publish (:415,776) — sync path bypasses it.
- Scheduled articles: cron 'ilwir-publish-scheduled-articles' */5 → /api/public/hooks/publish-scheduled (hard-coded lovable.app project URL in migr 20260614082759).
- No MCP article tools (ls mcp/tools | grep article/blog/post = 0). DB trigger on products publish: ABSENT.

## E) SELF-MARKETING
| Item | Where | Status |
|---|---|---|
| Promo codes | discount_codes; store_manage_promo_code.ts (list/upsert/pause) | EXISTS (manual) |
| Banners | store_promo_banners; store-manage-marketing.ts upsert_banner:94; read store-offers.functions.ts | EXISTS (manual) |
| Bundles | product_bundles; upsert_bundle:117; commerce-quote.server.ts:219 | EXISTS (manual) |
| Volume tiers / GWP | store_volume_tiers / store_gwp_offers; commerce-quote.server.ts:201,236 | EXISTS (manual) |
| Abandoned cart | src/routes/api/public/hooks/cart-abandonment.ts (388 lines; carts.recovery_push_sent_at/recovery_email_sent_at/recovery_code; template cart-recovery) | EXISTS-NOT-SCHEDULED: no cron.schedule in supabase/migrations (36 schedules listed, none cart); HANDOFF.md:3497-3498 "register the cart-abandonment cron" owner-gated; build-spec claims "job 99" (unverified, prod-only) |
| Wishlist back-in-stock / price-drop / low-stock | triggers trg_wishlist_variant_alerts + price alerts → wishlist_alert_events → _wishlist_alerts_notify net.http_post to hard-coded https://ilwirsports.app/api/public/hooks/wishlist-alerts (migr 20260705233844:115-178) → drain src/lib/wishlist-alerts.server.ts; templates wishlist-back-in-stock/price-drop/low-stock | EXISTS + EVENT-DRIVEN (no cron needed; depends on pg_net + cron_secret vault) |
| Push promo campaign | admin_send_promo_campaign → push_campaigns (status queued, audience all/role/city/club/session/topic); cron dispatch-scheduled-campaigns * * * * * → push-dispatch (topic support api.public.push-dispatch.ts:130) | EXISTS+SCHEDULED (manual trigger). BUG: inserts campaign_type:'promo' into push_campaigns which has NO campaign_type column (types.ts:7486 cols; migr 20260710015426:14 added it to notification_campaigns) → likely insert failure |
| admin_list_notification_campaigns | reads push_campaigns (not notification_campaigns) | EXISTS (naming mismatch) |
| notification_campaigns broadcasts | broadcast-dispatch cron */5 | EXISTS+SCHEDULED |
| New-product launch push/email on publish | negative grep (new.?product|product.?launch|drop) | ABSENT |
| Email templates (registry.ts:30-38) | store: order-receipt, guest-welcome, wishlist-back-in-stock, wishlist-price-drop, wishlist-low-stock, cart-recovery, membership-receipt | no promo/newsletter/new-arrival template — ABSENT |
| Best-seller badge refresh | refresh-store-best-sellers (only in OWNER-APPLY-RUNBOOK-015.md) | UNVERIFIED in migrations |
| Pending-order sweep | sweep-pending-orders cron | SCHEDULED |
| Membership boosts | grant-monthly-membership-boosts cron | SCHEDULED |
| Old ilwir-fcm-dispatch | retired (migr 20260702054500) | n/a |

## F) BROKEN / HALF-BUILT
1. FREE power_up claim grants no XP boost (claim inserts order as 'paid'; boost trigger AFTER UPDATE OF status; claim RPC only calls grant_product_entitlements_for_order which filters delivery='download').
2. Legacy MCP tool publish_product_with_confirmation (registered mcp/index.ts:169) bypasses product authority/RPC, skips catalog_visible + per-kind readiness.
3. process_scheduled_store_publishes sets status only (not is_active/catalog_visible), no readiness, no article hook.
4. MCP publish (store_publish_product_with_confirmation, bulk) never drafts/publishes companion article; only admin UI save does (and only with env flag). Unpublish sync only in store_set_product_active, not bulk.
5. Article↔product link is a body_md ILIKE heuristic (no FK); slug rename orphans the article.
6. syncProductArticleVisibility(true) publishes unreviewed AI drafts without the >=80 readiness gate.
7. store_create_product_from_json drops billing_model/external_url/metadata; store_create_product_draft lacks external_url/power_up metadata; store_update_product_draft accepts untyped z.record(any).
8. PDP fallback meta title/description hard-coded to "Muslim Football & Futsal Kit … XS–6XL" for all kinds; JSON-LD not kind-aware, no GEO.
9. admin_send_promo_campaign writes campaign_type to push_campaigns (column absent there).
10. Cart abandonment hook has no cron registration in repo migrations.
11. billing_model 'subscription' declared with no product path; membership tiers not manageable via MCP.
12. Hard-coded hook URLs in pg_cron/pg_net (lovable.app project URL and ilwirsports.app).
13. Pillar list duplicated in 4 places.
14. llms.txt static, lists one product.
