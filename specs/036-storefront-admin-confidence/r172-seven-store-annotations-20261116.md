# Spec 036 R172 — owner annotations A167–A173: product import + marketplace export

**Source:** Seven owner-marked browser comments, 16 November 2026, `/admin/store/products`. These are distinct annotations, not automatically completed acceptance items. Worktree: `fix/036-r172-store-import-export-seven`, originated from GitHub main containing R171 plus Lovable bot plan commit `c6ca77879`.

## Phase A — source-driven findings and owner decisions

- **A167 / Comment 1 — Copy agent prompt:** Owner wants a professional repeatable prompt for Gemini/ChatGPT/Antigravity and future MCP agents using a product URL, not an Apify-only task. Existing `APIFY_DATASET_AGENT_PROMPT` was Apify-first. MCP tools `store_import_marketplace_product` and `import_product_url_as_draft` already exist with preview -> explicit confirm -> inactive product draft. Do not create redundant tool names.
- **A168 / Comment 2 — Apify panel:** Owner has no Apify account and wants extraction facts in structured JSON. Make single-link the recommended path and agent JSON the offline advanced fallback; Apify dataset remains optional, not a dependency.
- **A169 / Comment 3 — URL importer:** This is the primary PagePilot/Kopy-like surface. Retain server-side safe URL parsing and source-specific recovery, AI polish only from retrieved facts, explicit editor review and rights-gated media. Never claim a protected marketplace was scraped when it returned 429/HTML with no product facts.
- **A170 / Comment 4 — Firecrawl:** Workspace catalog already had Managed-by-Lovable Firecrawl. The initial plan request was awaiting approval; while work proceeded, GitHub/Lovable bot independently committed `4f49365b8` — **Linked Firecrawl connector** (16 Nov). This is project-linkage evidence, not runtime product-scrape acceptance. Existing `firecrawl_product` adapter requires `ILWIR_FIRECRAWL_IMPORT_ENABLED` and a server-side `FIRECRAWL_API_KEY`; project linking does not by itself prove those runtime variables exist. No paid scraping was initiated. Dashboard: `https://lovable.dev/dashboard?connectors`; credential wiring and runtime checks remain open.
- **A171 / Comment 5 — live export scope:** Production read-only SQL shows 1 active, visible, published physical product (ILWIR Obsidian Energy), 2 active published `[QA]` digital tests, and 3 active published XP `power_up` products. All 5 QA/boost products must be excluded from seller uploads, as must drafts/archived/scheduled/inactive products; do not equate 22 admin directory rows with live eligible catalog. Eligible real digital downloads, if ever present, go to a clearly labelled restricted/rejected audit pending seller-specific approvals, never TikTok Shop MY virtual product upload.
- **A172 / Comment 6 — TikTok XLSX:** Verified owner official template `Tiktoksellercenter_batchupload_20261024_template.xlsx` is **byte-identical** to repo `src/assets/marketplaces/tiktok-20261024.xlsx` (635,446 bytes; SHA-256 `6AAC5B5E427ED272B24C42DC94BE84A631BEE2DF0215B6F73A6C4EB2E2751AFE`). User's generated `ilwir-tiktok-parcels-2026-11-16.xlsx` was ~4,194 bytes with 30 rejected variant rows, zero accepted, and empty template metadata row 2. Prior Cloudflare Worker `node:fs` template loader could not load original assets; fallback fabricated small workbook without Seller Centre guidance/validations.
- **A173 / Comment 7 — Shopee XLSX:** Official `Shopee_mass_upload_2026-10-29_basic_template.xlsx` is byte-identical to repo `src/assets/marketplaces/shopee-2026-10-29.xlsx` (99,839 bytes; SHA-256 `CC5EF40E3CB6E41944CD29CC4B5F3904637C60E573F9835EDCE316473D84F6FB`). Generated ILWIR Shopee file ~4,180 bytes, same 30 rejected variants; missing parcel Weight/Length/Width/Height and marketplace categories prevent ready rows. Never invent weights, SKU, costs, categories, media rights or shipping routes.
- **Source rights/security:** Authorized public JSON-LD/supplier API first; Firecrawl only with connected/approved managed credentials; open-source Crawlee/Crawl4AI/ScrapeGraphAI may help on authorized public pages but cannot bypass login/CAPTCHA, source terms or license. AI branding uses only owner-owned/licensed assets. Maintain unchanged published-product pricing/payment rails and store rollback.

## Phase B — source changes in isolated branch

- Add `product-import-agent-json.ts`: deterministic 250 KB/60-row schema parser, public HTTPS source URL, price cents/variants/images checks, no network or auto-creation; only existing explicit `createSelected` persists inactive drafts. Imported options remain review-only draft metadata; they are not silently written as saleable variants.
- Update `apify-agent-prompt.ts`: structured JSON schema, evidence/provenance/rights/missing, source methods and two-phase MCP usage. Move one-link importer to primary visual order; keep Apify optional fallback and JSON textarea for local review.
- Add server/client `marketplace-catalog-scope.ts`: only published, active, public visible physical or digital; no QA/test, power_up, archived, unpublished, future scheduled or draft copies.
- Enforce same filter in privileged `parcel-export.functions.ts` and marketplace preflight panel. Null `fulfillment_type` uses true `product_kind`; exclude digital from upload-ready and give explicit `Rejected` reason. Require a verified per-market numeric category ID before an upload-ready row. No fake category fallback.
- Serve exact original seller XLSX via Vite `?url` in browser and feed real template bytes to existing `buildMarketplaceWorkbook`, preserving original source metadata/guidance/styles/validations. Server returns safe vetted keyed rows for browser filling and a rejected audit; if original asset unavailable refuse instead of generating a misleading tiny workbook. Existing legacy server mode retained for MCP compatibility.
- Seller account upload, API category validation, carrier constraints, source image rights, and cross-device real browser acceptance remain **open**.

## Phase C / D — release evidence

- [x] Verified actual Windows seller template bytes and generated workbook rejection rows independently.
- [x] Read-only production public-store scope breakdown (no DB changes).
- [x] Focused 6 suites 51/51 PASS after fixture/test gate updates (pure live filter, original seller workbook preservation, browser asset loader, agent JSON, parcel builder, and existing admin import/security guards).
- [ ] Final TypeScript (8GB), final focused/adjacent tests, diff review and exact `PRE-PUSH GUARD: OK`.
- [ ] Reviewed non-force PR merged into GitHub main, Lovable imported exact SHA, deploy pending/result separately, mobile staff/guest Chrome and public smoke.
- [x] Lovable project connector linkage source commit `4f49365b8` independently imported. [ ] Runtime adapter credentials/flag and authorized one-link Shopee/Lazada/AliExpress/Amazon/Shopify/PDD source extraction acceptance. Provider 429 and CAPTCHA cannot be papered over.
- [ ] Actual TikTok/Shopee upload acceptance. Missing parcel/category, seller centre shipping channel settings, image ownership and brand proof remain owner-managed prerequisites.
- [ ] Production new user product import UI and MCP authenticated preview->confirm verified with approved noncustomer fixtures.

## Accounting

No marketplace account upload, paid actor calls, Shopify-like auto-listing, product media regeneration or real product publishing performed in source QA. R172 is source implementation plus guarded release, **not** seven complete live provider acceptances.
