# 025 Store future-proof: MCP store control audit

Scope: can the MCP connector fully run the ILWIR SPORTS store? Audit only. No source file was edited, no commit, no build, no live service called. HitPay untouched (sandbox). Paths are repo-relative to `/home/user/ilwirsports-9756ead5`. Line numbers are from the files as they stood during this audit.

Status key: COVERED = guard, write protocol and a test that exercises the handler. GAP = missing protection or missing test (see tasks.md). UNVERIFIED = needs live proof, or excluded from this run.

## Registration

- All 140 tool modules are imported in `src/lib/mcp/index.ts` and listed in the `wrapTools([...])` registry starting at line 192. Every store tool file has a matching import and a registry entry.
- `src/test/all-mcp-tools-registered.test.ts` (5 passed) and `src/test/mcp-registry-count.test.ts` (4 passed) pass.

## Guard model

- `requireStaff(ctx, STORE_ROLES)` in `src/lib/mcp/tools/_staff.ts`. `STORE_ROLES = admin, super_admin, store_manager` (`_staff.ts:34`).
- `requireAdmin(ctx)` in `src/lib/mcp/tools/_admin.ts` is used by the import, feed, JSON-LD and media-attach tools. It is stricter than `STORE_ROLES`: store managers cannot use those tools.
- The order, refund, sales and bulk tools delegate to `src/lib/store-order-ops.server.ts`. Its `guardStore` (`:42-46`) wraps `requireStaff`. Refunds use `REFUND_TOOL_ROLES = admin, super_admin, store_manager` (`:35`). The tool files themselves contain no guard call, so the guard is in the server module.

## Capability audit (owner list 1 to 11)

Tests Line = result of `npx vitest run src/test/<file>` (this run). "not run" means referenced but not executed.

| # | Capability | MCP tool | Server module | Guard | confirm_token | Test file → Tests line | Status |
|---|---|---|---|---|---|---|---|
| 1a | Create product from JSON (inactive draft, never publishes) | `store_create_product_from_json` | `src/lib/mcp/tools/store-create-product-from-json.ts` → `src/lib/store-product-editor`, `src/lib/store-product-schema`, `src/lib/store/product-contract` | requireStaff `:129` | n.a. (dry_run `:124`, INACTIVE draft) | `022-c2-07-json-create-atoms.test.ts` → 5 passed; `mcp-host-store-016.test.ts` → 30 passed | COVERED |
| 1b | Create product draft | `store_create_product_draft` | `store-create-product-draft.ts` → `store-product-schema`, `store/product-contract` | requireStaff `:59` | n.a. | `022-c2-07-json-create-atoms.test.ts` → 5 passed | COVERED |
| 2a | URL import as draft (Shopee/AliExpress/Lazada/Amazon), admin preview then confirm | `import_product_url_as_draft` | `src/lib/mcp/tools/import-product-url-as-draft.ts` → `src/lib/product-import.functions.ts`, `src/lib/slug` | requireAdmin `:31` | boolean `confirm` (`:42`, `:108`); no token | `mcp-import-url-draft-read-errors.test.ts` → 3 passed (read-error paths only) | UNVERIFIED — needs live test |
| 2b | Import marketplace listing as draft (writes inactive draft, idempotent by request_id) | `store_import_marketplace_product` | `store-import-marketplace-product.ts` → `product-import.functions.ts`, `product-import-normalize`, `import-draft.server` | requireAdmin `:44` | n.a. (no preview/confirm step; accepts `preferred_extractor`) | `mcp-import-status-read-errors.test.ts` → 9 passed; `import-draft-injection-contract.test.ts` → 4 passed; `import-draft-idempotency.test.ts` → 7 passed (tool name not referenced) | UNVERIFIED — needs live test |
| 2c | Retry failed import | `store_retry_import` | `store-retry-import.ts` → `_import-status.ts`, `store-import-marketplace-product` | requireAdmin `:35` | n.a. | `mcp-import-status-read-errors.test.ts` → 9 passed (no retry success-path test) | GAP |
| 2d | Import status | `store_get_import_status` | `store-get-import-status.ts` → `_import-status.ts` | requireAdmin `:19` | n.a. (read) | `mcp-import-status-read-errors.test.ts` → 9 passed; `022-mcp-safe-error-normalization.test.ts` → 9 passed | COVERED |
| 3a | Edit live product (price change needs token) | `store_update_live_product` | `store-update-live-product.ts` → `product-lifecycle`, `store-product-schema`, `store-product-truth` | requireStaff `:80` | price change: confirm_token `:75`, required `:168`; other live edits: no preview | `mcp-store-typed-patch-021.test.ts` → 8 passed; `022-c-phase-c-hardening.test.ts` → 23 passed | COVERED (non-price live edits see S015) |
| 3b | Bulk edit up to 50 products (active, price, compare-at, tags) | `store_bulk_update_products` | `store-bulk-update-products.ts` → `store-order-ops.server.ts` `storeBulkUpdateProducts` (`:526`) | guardStore `:530` | NO: boolean `confirm` (`:589`), plan not hash-bound | `mcp-full-control-1008.test.ts` → 22 passed | GAP |
| 4a | Media add/remove/reorder/alt/primary, video, spin | `store_manage_product_media` | `store-manage-product-media.ts` → `store-media-input`, `store/product-authority.server` | requireStaff `:61` | diff_hash preview then confirm (`:45`, `:56`) | `021-t068-product-images-durable-audit.test.ts` → 11 passed; `mcp-store-media-021.test.ts` → 9 passed | COVERED |
| 4b | Attach media from URL with rights (rehost at confirm) | `attach_product_media_with_confirmation` | `attach-product-media-with-confirmation.ts` | requireAdmin `:30` | boolean `confirm` (`:17`, `:64`) | `mcp-attach-media-read-errors.test.ts` → 3 passed; `022-sm-error-mapping.test.ts` → 11 passed (no success or rights-refusal test) | GAP |
| 5a | Variants (replace owned set) | `store_set_variants` | `store-set-variants.ts` → `store-variant-input`, `store/product-authority.server` | requireStaff `:44` | diff_hash (`:50`) | `mcp-store-variants-021.test.ts` → 9 passed | COVERED |
| 5b | Packages (link/unlink variants) | `store_manage_product_packages` | `store-manage-product-packages.ts` → `store/product-authority.server` | requireStaff `:48` | diff_hash (`:89`) | `mcp-store-packages-021.test.ts` → 11 passed; `022-s-packages.test.ts` → 7 passed | COVERED |
| 6a | Publish (readiness re-checked at confirm) | `store_publish_product_with_confirmation` | `store-publish-product-with-confirmation.ts` → `store-product-truth`, `store/product-audit-surface` | requireStaff `:65` | confirm_token, 15 min (`:59`) | `mcp-publish-patch-allowlist.test.ts` → 2 passed; `mcp-boundary-audit.test.ts` → 8 passed; `s019-publish-effects.test.ts` → 23 passed | COVERED |
| 6b | Unpublish / archive / restore | `store_set_product_active` | `store-set-product-active.ts` → `store/product-authority.server` | requireStaff `:50` | diff_hash (`:42-43`), stale refused | `mcp-store-visibility-protocol-021.test.ts` → 10 passed; `mcp-store-restore-021.test.ts` → 6 passed; `021-t067-visibility-durable-audit.test.ts` → 6 passed | COVERED |
| 6c | Delete (only when no order ever included it) | `store_delete_product` | `store-delete-product.ts` → `store/product-authority.server` | requireStaff `:37` | diff_hash (`:42`), one transaction | `mcp-store-delete-confirm-021.test.ts` → 7 passed; `mcp-store-delete-concurrency.test.ts` → 19 passed | COVERED |
| 6d | Edit product draft | `store_update_product_draft` | `store-update-product-draft.ts` → `store-product-schema`, `store/product-authority.server` | requireStaff `:51` | diff_hash (`:45`) | `mcp-store-current-authority.test.ts` → 4 passed; `mcp-store-confirmation-boundary.test.ts` → 5 passed; `mcp-store-durable-audit.test.ts` → 7 passed | COVERED |
| 7a | Promo codes (new codes saved as draft unless published + confirm) | `store_manage_promo_code` | `store-manage-promo-code.ts` (writes via tool; no separate server module) | requireStaff `:42` | boolean `confirm`, live only (`:73`); no preview | `022-sm-error-mapping.test.ts` → 11 passed (error mapping only) | GAP |
| 7b | Marketing: banners, bundles, volume tiers, deactivate | `store_manage_marketing` | `store-manage-marketing.ts` | requireStaff `:66` | boolean `confirm` for live (`:102`); no preview | none (tool name and module not referenced in any test) | GAP |
| 8a | Orders list and get | `store_list_orders`, `store_get_order` | `store-order-ops.server.ts` `storeListOrders` `:73`, `storeGetOrder` `:144` | guardStore `:77`, `:145` | n.a. (read) | `mcp-full-control-1008.test.ts` → 22 passed | COVERED |
| 8b | Order status and tracking | `store_update_order_status` | `store-update-order-status.ts` → `order-transitions`, `store-order-ops.server.ts` `storeUpdateOrderStatus` (`:228`) | guardStore `:241` | boolean `confirm`; preview shows current → next (`:265-278`) | `022-c2-mcp-order-shipment.test.ts` → 3 passed; `022-c2-admin-order-shipment.test.ts` → 4 passed | COVERED |
| 8c | Refund with amount read-back | `store_refund_order` | `store-refund-order.ts` → `store-order-ops.server.ts` `storeRefundOrder` (`:326`), `@/lib/refund/refund-order` | guardStore REFUND_TOOL_ROLES `:330` (`:35`) | NO: boolean `confirm` (`:412`); preview returns refund_cents (`:358-363`); result returns amount_cents (`:433`) | `022-w4-store-refund-replay.test.ts` → 5 passed; `021-d3f4-refunded-bypass.test.ts` → 5 passed; `022-s-refund-ceiling.pglite.test.ts` → 15 passed; `022-mcp-confirm-token-uses.pglite.test.ts` → 7 passed | GAP (money path not token-bound) |
| 9 | Sales report (paid orders only) | `store_sales_report` | `store-order-ops.server.ts` `storeSalesReport` (`:454`) | guardStore `:458` | n.a. (read) | `mcp-full-control-1008.test.ts` → 22 passed | COVERED |
| 10a | Article list and get | `store_list_articles`, `store_get_article` | `store-list-articles.ts`, `store-get-article.ts` | requireStaff (both) | n.a. (read) | `s019-article-tools.test.ts` → 7 passed; `022-mcp-store-articles.test.ts` → 7 passed | COVERED |
| 10b | Article create (readiness ≥ 60) | `store_create_article` | `store-create-article.ts` → `@/lib/admin-articles.functions` (`buildReadinessReport`) | requireStaff `:141` | confirm_token (`:131`, `:200`) | `022-mcp-store-articles.test.ts` → 7 passed; `022-c-qa-cleanup-and-signing.test.ts` → 22 passed | COVERED |
| 10c | Article update (locks copy with metadata.auto=false) | `store_update_article` | `store-update-article.ts` | requireStaff `:50` | n.a. | `s019-article-tools.test.ts` → 7 passed | COVERED |
| 10d | Article status: draft / publish / schedule | `store_set_article_status` | `store-set-article-status.ts` → `admin-articles.functions` | requireStaff `:39` | NO: no preview; readiness ≥ 60 only (`:102`); no per-slot or drip check | `s019-article-tools.test.ts` → 7 passed; `022-mcp-store-articles.test.ts` → 7 passed | GAP (see S005) |
| 10e | Article archive or draft delete | `store_delete_article` | `store-delete-article.ts` | guard in handler (STORE_ROLES) | confirm_token (`:34`) | `022-mcp-store-articles.test.ts` → 7 passed | COVERED |
| 10f | Rerun publish effects (SEO, article, launch) | `store_rerun_publish_effects` | `store-rerun-publish-effects.ts` | requireStaff `:35` | n.a. (idempotent) | `s019-article-tools.test.ts` → 7 passed | COVERED |
| 10g | Share article links | `share_article` | `share-article.ts` (RLS read as the caller via `supabaseForUser`; read-only, published only) | none by design | n.a. (read) | `022-rv-connector-guide.test.tsx` → 3 passed (tool name in a list only; handler not tested) | GAP (no handler test; low risk) |
| 10h | Digital upload grant | `store_create_digital_upload` | `store-create-digital-upload.ts` → `store/digital-asset-upload` | requireStaff `:44` | diff_hash (`:65-84`) | `mcp-store-upload-grant-021.test.ts` → 9 passed | COVERED |
| 10i | Attach digital asset (URL or storage_path) | `store_attach_digital_asset` | `store-attach-digital-asset.ts` → `store/digital-asset-upload` | requireStaff `:46` | n.a. (no confirm step) | `mcp-store-upload-attach-021.test.ts` → 6 passed; `mcp-attach-digital-asset-authority-audit.test.ts` → **1 failed, 1 passed** | GAP (failing audit test, see S010) |
| 11a | Channel feed status | `admin_get_channel_feed_status` | `admin-get-channel-feed-status.ts` | requireAdmin `:14` | n.a. (read) | `mcp-channel-feed-status-urls.test.ts` → 2 passed | COVERED |
| 11b | Feed preview diff | `feed_preview_diff` | `feed-preview-diff.ts` | requireAdmin `:15` | n.a. (preview) | `mcp-feed-read-errors.test.ts` → 5 passed. `mcp-feed-preview-diff-ids.test.ts` and `021-d3f6-feed-diff.test.ts` EXCLUDED (another worker editing) | UNVERIFIED — excluded from run |
| 11c | Diagnose product | `admin_diagnose_product` | `admin-diagnose-product.ts` | requireStaff `:17` plus requireAdmin | n.a. (read) | `mcp-diagnose-product-feed-inclusion.test.ts` → 4 passed; `mcp-truthful-status-1012.test.ts` → 7 passed | COVERED |
| 11d | Validate product JSON-LD | `validate_product_jsonld` | `validate-product-jsonld.ts` → `seo-jsonld-validate`, `store/product-jsonld` | requireAdmin `:89` | n.a. (read) | `seo-jsonld-validate.test.ts` → 7 passed (library only); `mcp-boundary-audit.test.ts` → 8 passed (name reference) | GAP (no tool-level test) |

Totals: COVERED 22, GAP 10, UNVERIFIED 3 (2a, 2b, 11b). Adapter rows below are counted separately as UNVERIFIED.

## Write-protocol summary

- diff_hash preview then confirm: product media, variants, packages, product draft, set active / archive / restore, delete, digital upload.
- confirm_token (issued at preview, time-limited): publish, live price change, article create, article delete.
- Boolean `confirm` only, with no token and no hash binding: bulk update, refund, order status, promo live publish, marketing live, attach-media, import-url-as-draft.
- No preview or confirm at all: article status (publish/schedule), article update, rerun publish effects, store_import_marketplace_product (writes an inactive draft only), attach digital asset via storage_path, promo draft upsert.

## Adapters (marketplace import)

Routing: `adaptersForUrl` in `src/lib/product-source-adapters.server.ts:498-507`. Protected marketplace order is `apifyActorAdapter` (`:441`), then `publicReaderAdapter` (`:335`), then `directHtmlAdapter` (`:222`). Generic pages use direct HTML first, then the public reader. Protected detection is `isProtectedMarketplace` in `src/lib/product-source-types.ts:103-108`. Host detection is `detectSourceProvider` in `:88-95`.

| Marketplace | Host match (`product-source-types.ts`) | Protected | Adapter chain (in order) | Default Apify actor (`product-source-adapters.server.ts:59-64`, overridable by `APIFY_ACTOR_<PROVIDER>`, `:66-70`) | Apify credentials needed (`:73-79`) | Tests | Status |
|---|---|---|---|---|---|---|---|
| Shopee | `shopee.com.my` or host contains `shopee.` (`:92`) | yes (`:105`) | apify → public reader (`r.jina.ai`, `:343`) → direct HTML | `easyapi~shopee-product-scraper` | yes: `LOVABLE_API_KEY` and `APIFY_API_KEY` env names | routing `product-source-adapters.test.ts:28, :35, :48`; `apify-import-truth.test.ts` → 2 passed | UNVERIFIED — needs live test |
| AliExpress | host contains `aliexpress.` (`:91`) | yes (`:106`) | same | `epctex~aliexpress-scraper` | yes | detection only (`product-source-adapters.test.ts:29`); no routing test | UNVERIFIED — needs live test |
| Lazada | host contains `lazada.` (`:94`) | yes (`:108`) | same | `easyapi~lazada-product-scraper` | yes | none specific | UNVERIFIED — needs live test |
| Amazon | host contains `amazon.` (`:93`) | yes (`:107`) | same | `junglee~amazon-crawler` | yes | none specific | UNVERIFIED — needs live test |

Notes for every marketplace row:
- The apify adapter is always in the chain when an actor id is configured, and defaults always exist. With no credentials it throws "Browser-capable marketplace extraction is not connected yet" (`product-source-adapters.server.ts:452-456`), and the chain falls through to the public reader.
- The public reader sends the full listing URL to a third-party service (`https://r.jina.ai/<url>`, `:343`). This is a data-egress point for the security review. It is not a secret.
- Direct HTML is last for protected marketplaces, by design (`:498-502` comment). Its result is only trusted if `hasProductTruth` passes.
- Extraction service calls go to `https://connector-gateway.lovable.dev/apify` (`:56`) with the key in headers. Values were not read or printed.
- `store_import_marketplace_product` and `import_product_url_as_draft` both call `extractProductImportPreview` (`src/lib/product-import.functions.ts:203-237`), so both use this chain. `preferred_extractor` accepts `direct_html`, `public_reader`, `apify_actor`.
- TikTok is detected (`:95`) but is not protected; it uses the generic chain. Out of scope.
- No adapter is claimed to work live. Every marketplace row is UNVERIFIED until Phase D runs.

## Test run summary

- Ran 60 test files, one at a time, `timeout 300 npx vitest run src/test/<file>`. The brief said "max ~40"; the extra files were needed to cover every cited test.
- Excluded by instruction: `mcp-feed-preview-diff-ids.test.ts`, `021-d3f6-feed-diff.test.ts`.
- Not run (outside scope): `pdp-preview-parity.test.tsx`, `catalog-sql-supersession.test.ts`, `release-payment-boundaries.test.ts`.
- New failures found (not on the known list): `022-sm-store-mcp-matrix.test.ts` → **12 failed | 37 passed (49)** (`TypeError: supabaseAdmin.from(...).select(...).eq(...).or is not a function`, 4 of the failing names are article publish/unpublish propagation). `mcp-attach-digital-asset-authority-audit.test.ts` → **1 failed | 1 passed (2)** (audit row attribution: `expected { id: 'asset-1', …(4) } to deeply equal { id: 'asset-1', …(3) }`).
- Full per-file Tests lines are in the table above and in the list below.

Tests lines (all from this run):
mcp-full-control-1008 22 passed; 022-w4-store-refund-replay 5 passed; 021-d3f4-refunded-bypass 5 passed; 022-c2-mcp-order-shipment 3 passed; 022-c2-admin-order-shipment 4 passed; mcp-store-delete-confirm-021 7 passed; mcp-store-delete-concurrency 19 passed; mcp-store-variants-021 9 passed; mcp-store-packages-021 11 passed; 022-s-packages 7 passed; mcp-store-visibility-protocol-021 10 passed; mcp-store-restore-021 6 passed; 021-t067-visibility-durable-audit 6 passed; mcp-store-upload-attach-021 6 passed; mcp-store-upload-grant-021 9 passed; mcp-store-media-021 9 passed; 021-t068-product-images-durable-audit 11 passed; mcp-store-typed-patch-021 8 passed; mcp-store-scheduling-021 4 passed; mcp-store-manager-lane 2 passed; mcp-store-confirmation-boundary 5 passed; mcp-store-current-authority 4 passed; mcp-store-durable-audit 7 passed; mcp-publish-patch-allowlist 2 passed; 022-mcp-store-articles 7 passed; s019-article-tools 7 passed; mcp-import-url-draft-read-errors 3 passed; mcp-import-status-read-errors 9 passed; product-source-adapters 10 passed; apify-import-truth 2 passed; import-draft-idempotency 7 passed; import-draft-injection-contract 4 passed; 015-mcp-store-tools 14 passed; 022-sm-store-mcp-matrix 12 failed, 37 passed (49); mcp-store-registry-021 6 passed; 022-mcp-confirm-token 10 passed; mcp-diagnose-product-feed-inclusion 4 passed; mcp-channel-feed-status-urls 2 passed; 022-c2-07-json-create-atoms 5 passed; mcp-store-gap-closure-021 15 passed; mcp-store-capability-truth-021 9 passed; 022-s-refund-ceiling.pglite 15 passed; mcp-feed-read-errors 5 passed; 022-sm-error-mapping 11 passed; mcp-boundary-audit 8 passed; s019-publish-effects 23 passed; seo-jsonld-validate 7 passed; 022-mcp-safe-error-normalization 9 passed; all-mcp-tools-registered 5 passed; mcp-registry-count 4 passed; mcp-attach-media-read-errors 3 passed; mcp-host-store-016 30 passed; 022-mcp-confirm-token-uses.pglite 7 passed; 022-rv-connector-guide 3 passed; mcp-store-delete-concurrency 19 passed; mcp-premium-017 16 passed; 022-c-qa-cleanup-and-signing 22 passed; mcp-attach-digital-asset-authority-audit 1 failed, 1 passed (2); mcp-truthful-status-1012 7 passed; 022-c-phase-c-hardening 23 passed; 021-t044-variant-packages-durable-audit 10 passed.

## Top gaps

1. Bulk update, refund, promo, marketing, attach-media and article status write paths use a plain boolean `confirm` (or none) instead of a hash or token bound to the previewed change (S003, S004, S001, S002, S006, S005).
2. `store_set_article_status` can publish or schedule with no preview and no drip-slot check, which conflicts with the AGENTS.md drip rule unless enforced elsewhere (UNVERIFIED) (S005).
3. Marketplace import has no proof for any of the four providers. Only Shopee routing is unit-tested (S012, D01 to D03).
4. Existing failing tests: `022-sm-store-mcp-matrix` (12) and `mcp-attach-digital-asset-authority-audit` (1) (S011, S010).
5. Two different import protocols, and the import, retry, feed and attach tools are admin-only while the rest of the store is store-manager accessible (S013, S014).

## Not done

- No live proof of any marketplace import, of any store write, or of any order or refund.
- `feed_preview_diff` not verified this run (excluded).
- Did not investigate the known pre-existing failures in `pdp-preview-parity`, `catalog-sql-supersession`, `release-payment-boundaries`.
- Did not read the Apify credential values. Only the env variable names were read.
- Did not open the Lovable side or `scripts/live-smoke.mjs`.
