# Spec036 R87 — A40/A42/A43 Firecrawl public product preview + media-rights boundary

14 Nov 2026 MYT. These are the **existing** owner comments from 10 Nov, not new screenshot annotations: A40 explicitly demands Firecrawl on /admin/store/products, A42 an open-source JSON extractor/skill, A43 unified multi-marketplace importer. A41 seller exports is related but separate. Original quotes at owner-43-verbatim-20261110.md; grouped ledger at five-day-workstream-groups-20261114.md.

## Phase A — audited baseline
- Production source currently has direct HTML/JSON-LD, public reader and Apify actor adapters, source-aware canonical normalize/draft writer, admin URL/dataset preview, and MCP preview -> confirm private draft. **Firecrawl was absent from repo entirely.** Workspace catalog reports Firecrawl enabled, but no verifiable project-linked runtime. Owner Lovable screenshot showed Firecrawl Connected/Projects 0. A workspace connector switch is NOT proof this project has a usable production API key.
- Official Firecrawl Docs support a deterministic `product` format in `POST /v2/scrape`: title, category, brand, description, and variants with price/currency, values, availability.inStock, images. No guarantee anti-bot Shopee/Lazada works. Official Lovable docs state project must be linked separately. Public-web terms/permissions still apply.
- Existing import panel automatically ran rehost/ILWIR-brand on ALL source images during draft save without an explicit rights check. Copying discovered photos needs actual permitted rights, even for a private product draft.
- Real production customer-facing payment remains live, no fabricated paid checkout. No provider API credential/secret value printed or changed.

## Phase B — scoped code and skill
- New **server-only** `firecrawl-product-adapter.server.ts`: opt-in when a staff/MCP caller explicitly requests `firecrawl_product`, with BOTH `ILWIR_FIRECRAWL_IMPORT_ENABLED=1` and server `FIRECRAWL_API_KEY`. URL SSRF validation occurs before provider fetch; direct endpoint /v2/scrape, product-only format, bounded timeout, no scraping on default previews, no DB write, no image mutation.
- Adapter maps real variant cents/currency, options, in-stock **signal** without numeric stock, HTTPS images and supplier brand provenance. Different variant prices do not become an invented one-price seller claim. Response missing product or failed provider errors are explicit, never fabricated.
- Admin URL importer: opt-in Firecrawl preview CTA, recovery button/attempt diagnostics, guards AI-polish on fully unparseable pages. MCP store_import_marketplace_product and store_retry_import advertise the same exact opt-in extractor in their existing preview+confirm, idempotent PRIVATE DRAFT contract.
- **Rights confirmation:** Apify dataset batch and single URL save each start unchecked; without confirmation they save inactive drafts **without copying third-party images**; confirming permits licensed photo rehosting/ILWIR framing. Source metadata records the confirmation, resets when source/selected items change. Never implies scraping grants image licenses.
- Repo reusable agent skill: skills-source/ilwir-safe-product-import/SKILL.md. Verified candidates: Firecrawl AGPL-3 server, Crawlee Apache-2, Crawl4AI Apache-2, Scrapy BSD-3, Scrapling BSD-3. Do not add heavyweight crawler runtime into server request worker.
- 6 relevant import regression suites **34/34 PASS** after media-rights guard. One earlier broad suite added unrelated `036-admin-mobile-geo-import.test.ts` whose existing expectation about raw product table HTTP206 failed (1/36) in unrelated `src/lib/store-public-catalogue-health`; this is a baseline tracked separately, not silently changed or counted as Firecrawl regression.

## Phase C/D release checklist
- [x] A: Original A40/A42/A43 wording reopened, repo adapters and connected workspace catalog inspected, official Firecrawl docs and licenses checked.
- [x] B: Opt-in server-only adapter, UI/MCP preference and media consent, rights skill, 34 focused tests.
- [x] C: PR #62 merged main cd8934c829e6bd7737db9c0efaff0535d2a4b326, TypeScript/prepush guard and 34/34 focused tests; Lovable exact source imported; both domains HTTP200 deployment cbf7c5ee-d283-4261-b506-02d7accb8fba. No local production build.
- [x] D browser/role: authenticated Chrome 320/375/491/853 /admin/store/products HTTP200 Firecrawl CTA visible (disabled with empty URL), no overflow or JS errors; guest redirected /admin/login with private import hidden.
- [ ] D provider acceptance: Firecrawl request requires actual linked project server secret + permitted licensed source and successful private draft, STILL BLOCKED_EXTERNAL. Do not create fake products or copy protected photos.
- [ ] A41 TikTok and Shopee MY seller template/actual import rejection reasons and acceptance, source supplier rights, and per-provider marketplace anti-bot remain independent OPEN external gates.
- [ ] A43 FishPilot-like unified multichannel provider parity remains PARTIAL; do not claim copied third-party proprietary backend or guaranteed scraping.
- [ ] Follow-up G4: rights gate for OTHER legacy import actions, provider error budget/rate limits, actual seller-centre import fixture, price-stock parity and channel sync.

Source references:
- https://docs.lovable.dev/integrations/firecrawl
- https://docs.firecrawl.dev/features/scrape
- https://github.com/firecrawl/firecrawl
- https://github.com/apify/crawlee
- https://github.com/unclecode/crawl4ai
- https://docs.apify.com/platform/storage/dataset
