# Spec 037 — Agent 3 catalog/import handoff (2026-11-23 MYT)

**Owner:** Agent 3/5, catalog/import specialist. **Coordinator:** Agent 5.
**Feature branch/worktree:** `agent/037-catalog-import-20261123` / `D:/app/ilwirsports2/_codex_work/spec037-agent3-catalog`.
**Read:** root `AGENTS.md`, `HANDOFF.md`, Spec 037 spec/plan/tasks/analysis/clarifications, PR #177 owner 19-annotation register, installed SpecKit v1.1.2 instructions for all seven phases.
**Do not modify:** Agent 5 canonical `tasks.md`, Agent 1 quote/discount and checkout engines, Agent 2 Products index route, Agent 4 MCP adapters.
**Change type:** non-migrating, draft-only source improvement; no customer/order/inventory/payment mutations; no live publish by this branch.

## Scope and authoritative acceptance states

| Owner ID | Work in this branch | Still needed before LIVE_ACCEPTED |
| --- | --- | --- |
| 037-A04 One-link | Existing authorized URL extractor + Firecrawl optional adapter; refactor Products quick import to use single canonical private draft authority, preserving variants/rights/idempotency | Live Firecrawl project credentials and opt-in, safe fetch/timeout/SSRF receipt, browser preview/draft success; no authenticated bypass |
| 037-A05 Fetch + structured agent JSON | Versioned v1 parser, field-path validation and duplicate SKUs; server re-parses original raw JSON before writing private draft, variant source facts retained | Server-role negative/positive integration, authenticated browser/agent/MCP interaction via Agent 4 and durable audit receipt |
| 037-A06 TikTok/Shopee XLSX | Existing official-region 2026 fixture templates/strict scoped export and reopen test suites inspected, preserved, no QA export | Run safe XLSX fixtures and independent reopen tests; required category-specific seller-region templates, actual upload/acceptance by TikTok/Shopee, shipping/media/category mapping |
| 037-A08 New Product | Existing products/digital/XP/external-link schemas audited; import produces private editable drafts; typed Agent 4 server contract delivered | Complete physical/digital/free/external editor matrix, publish/schedule, permission/asset/browser QA, variant editor, download licensing and fulfillment/SEO details |
| 037-A09 Bundles/gifts | Existing `product_bundles` currently only ID/name/product_ids/discount_pct/active; no second price engine introduced | Agent 1 quote contract, schema and lifecycle for fixed/configurable kits, gift selection/stock reservation/cancellation/limits/expiry/refunds, concurrency tests and provider/checkout acceptance |
| 037-A10 Duplicate Import UX | Both /admin/store/import and Products import panel use `normalizeImportedProduct` + `persistImportDraft` authority; deep links remain | Agent 2 Products quick-action integration, role-based live browser parity, advanced jobs/history/provider-error workspace |

None of these six receives **LIVE_ACCEPTED** based only on local source or tests.

## Seven-step SpecKit workflow (Agent 3-scoped artifacts; master register untouched)

1. **/spec-specify:** Scope A04/A05/A06/A08/A09/A10, user stories and non-negotiable private-draft acceptance recorded above.
2. **/spec-clarify:** Default conservative assumptions: supplier price is COST claim, not ILWIR retail; source stock is claim, not warehouse inventory; absence of specifications is flagged, not inferred; media rights not conveyed by scraping; no CAPTCHA/login bypass; roles come from server. Source or rights uncertainty blocks publish.
3. **/spec-plan:** Reuse `src/lib/product-import-normalize.ts` and `src/lib/import-draft.server.ts` rather than a new writer; existing `saveImportDraft`, `importUrlToDraft`, `firecrawl-product-adapter.server.ts`. Introduce only a server-validated structured-agent bridge. No migration or finance engine changes.
4. **/spec-tasks:** T3-01 strict versioned JSON and error paths; T3-02 canonical structured JSON server import; T3-03 dedicated Import variant retention; T3-04 Products embedded URL/JSON/Apify private-draft parity; T3-05 safe variant and media evidence tests; T3-06 marketplaces and gift lifecycle gap report; T3-07 TypeScript/security/tests/independent review/PR; T3-08 eventual live role/browser/provider acceptance, open until evidence.
5. **/spec-analyze:** Risk: previous Products import called generic `upsertProduct` and placed supplier cents into sale field; dedicated Import dropped preview variations; malformed agent variants silently disappeared; repeated import could produce duplicate products; protected dataset URL/stock/media rules at risk. Test the opposite of those defects, not just happy path.
6. **/spec-implement:** Changes under Agent 3-owned specialized importer, typed JSON parser and server import functions. All draft writes must cross `persistImportDraft`; client editor cannot mark publish, stock or retail value. Scoped regression in `src/test/037-agent3-import-contract.test.ts` and existing import/export tests.
7. **/spec-converge:** Merge only after Agent 5 + Agent 1/2/4 integration review, green guarded PR, authenticated role/browser receipt, provider acceptance where applicable. Keep unproven steps **NOT DONE**.

## Versioned AI-agent/MCP ingress contract (Agent 4 integration)

Input schema name: `ilwir.product-import.v1`. A remote agent must return **plain JSON**, not Markdown, under 250000 chars, maximum 60 `products` and 50 variants/product. Illustrative authorized data:

```json
{
  "schema_version": "ilwir.product-import.v1",
  "source": { "url": "https://supplier.example/catalog/example" },
  "products": [{
    "source_url": "https://supplier.example/catalog/example",
    "title": "Supplier-verified name",
    "description": "Sourced details; no made-up features",
    "price_cents": null,
    "currency": "MYR",
    "brand": "",
    "images": [],
    "variants": [{"sku":"EXAMPLE-S","size":"S","color":null,"stock":null,"price_cents":null,"raw_options":{}}],
    "warnings": ["Package dimensions not supplied"]
  }]
}
```

**Server action:** `saveStructuredAgentImportDraft`, authenticated POST in `src/lib/product-import.functions.ts`.
**Input:** `{ rawJson: string, rowIndex: number, requestId: UUID }`.
**Required checks:** `requireSupabaseAuth` and `assertStoreStaff`, server-side `parseAgentProductJson` and DNS/SSRF guard. Index is zero-based and bounded 0–59; unrecognized schema versions, duplicate SKUs (case-insensitive), malformed media/variants, unsafe public URLs and invalid cents/stock receive field-level errors like `$.products[0].variants[0].sku`. Unexpected public/internal DNS or credential-bearing URLs fail before write. Agent 4 must not create an independent insert/update; call this authority and preserve the request ID across retries.

**Output:** `{ id, slug, title, publishBlockers }` on success; `ProductImportValidationError.issues[]` for invalid data, or explicit authorization/network errors. This creates a catalog-private draft only: `is_active=false`, `catalog_visible=false`, `price_cents=0`, variant stock 0, source claims in reviewed provenance. Idempotency (existing `import_request` hash/actor/request ID) refuses replay conflict or overwrite of edited drafts. Never assume a successful import implies publish or image-rights approval.

**URL path:** `importProductFromUrl` previews source; `saveImportDraft` privately saves staff-reviewed facts. Alternate `importUrlToDraft` uses the same normalize/persist boundary. Firecrawl is available only when explicit `preferredExtractor="firecrawl_product"`, `ILWIR_FIRECRAWL_IMPORT_ENABLED=1`, and server `FIRECRAWL_API_KEY`; Lovable integration catalogue alone does not establish those runtime requirements.

**Agent 2 integration:** Retain Products quick Import action and embedded `-import-sources-panel.tsx` specialization; use dedicated `/admin/store/import` for advanced history/jobs/diagnostics. No independent product-writer logic. Keep legacy deep links and responsive UI.

**Agent 1 bundle/gift contract (required before A09):** The quote engine alone selects eligible lines and discount class/stacking, returns immutable priced line/item/quote IDs, and enforces amount/zero-price/gift limits. Bundle configuration service supplies only `bundle_id`, eligible product IDs/quantities, gift option IDs and claims; it never computes a checkout amount. Reserve gift stock and ordinary units atomically in one transaction, keyed by quote/order idempotency key, and release reservations for expiration/cancellation/partial removal; refund only the original committed amount. Positive/negative tests: missing/unpublished gift, gift stock depletion, concurrent last gift, expired campaign, duplicate promotions, invalid product/variant, different bundle quantity, refund and order cancellation. Agent 4 remote adapter calls same quote authority.

## Existing source and storage audited

`products` supports `physical`, `digital_download`, `power_up`, `external_link`; status/schedule/archives, option/personalization metadata and SEO fields already exist. Product images/variants and digital assets are separate tables. `product_bundles` currently provides percentage-only discounts and no gift-reservation ledger; one inactive bundle observed in read-only production schema.

Existing Shopee/TikTok artifacts in `src/assets/marketplaces/` come from October 2026 template downloads. Tests must open generated Excel and compare real workbook structure, not claim Seller Centre provider acceptance. Provider formats are category-specific and may change. Existing guarded exports are restricted to eligible live merchandise; never bulk-publish QA, draft, scheduled or archived items.

## Release and evidence

Actual Git SHA, test counts, reviewer verdict, PR and browser receipts must be appended after execution; **do not mark any test PASS in advance**. `npm/node_modules` is shared by read-only junction to sibling with identical `bun.lock`, not an installation or committed dependency. No production database writes or deployment conducted by this Agent 3 branch.

**NOT DONE:** Full product-kind authoring/publish E2E, marketplace seller acceptance, agent MCP E2E, Firecrawl credential test, merchant UX/role browser checks, full bundle/gift transactional lifecycle, production deployment and observed receipts.

## Agent 3 validated checkpoint — 2026-11-23 MYT

- Focused source regressions: **77/77** across six suites (A04/A05/A06/A10; earlier checkpoint). Security credential/injection suite separately **4/4** after uncontended rerun. Two additional physical test-workbooks were written as real XLSX to OS-temp, reopened and checked **2/2**. Added cross-origin API-credential redirect tests **2/2** (now 13 in marketplace adapter suite). The complete 8-suite focused run is now **86/86**; separate injection gate is **4/4**, making **90 unique source tests** overall; five new server-handler behavioral tests are included. do not conflate with authenticated production tests. Exact final combined run/TypeScript outcome must be recorded before PR.
- Found and repaired cross-origin Firecrawl bearer-token redirect risk in the shared guarded `fetchWithTimeout`: authenticated redirects to another origin now fail before any second request. A public unauthenticated redirect remains allowed but passes SSRF checks at each hop.
- Stringently reject unsafe JSON media rather than silently retaining an HTTP image. Retained the R172 valid fixture with valid HTTPS media only. Added negative coverage for unsupported version, duplicate case-insensitive SKU, unsafe URL, malformed options, bad stock/cents and publication authority.
- TikTok template stores grams; Shopee stores kilograms. Test confirmed **850 grams → 0.85 kilograms**, retains row-2 machine header, source-backed test SKU, price, image and rejection sheet. The test fixture contains **only synthetic test data** and is never uploaded; uploaded Seller Centre acceptance **UNVERIFIED**.
- Server action for Agent 4: `saveStructuredAgentImportDraft({rawJson,rowIndex,requestId})`. Caller must hold an authenticated store-staff role, no direct product insert. Re-validate original JSON server-side and check source DNS/SSRF. Use same UUID on retry; no auto-publish or media rights claims.
- External official docs checked: Firecrawl v2 Product scraping (<https://github.com/firecrawl/firecrawl/tree/main/apps/python-sdk>); TikTok Shop Malaysia seller bulk listing (<https://seller-my.tiktok.com/university/essay?knowledge_id=7753778887919361&lang=en>) requires a SKU row per variant combination; Shopee Malaysia mass upload user guide (<https://cdngarenanow-a.akamaihd.net/shopee/seller/seller_cms/28ac39403f0739124167a7f0d9ae9540/%5BMY%5D%20Mass%20Upload%20User%20Guide.pdf>); Shopify productSet documented (<https://shopify.dev/docs/api/admin-graphql/latest/mutations/productSet>). These inform patterns, not copied source.
- Independence/release: `scripts/review-diff.cjs` found zero findings at the first uncommitted scan; final post-stage review is required. No live Firecrawl credentials, merchant-channel acceptance, Agent4 MCP E2E, checkout/gift transaction, independent reviewer sign-off or authenticated browser/deployment receipt yet.
