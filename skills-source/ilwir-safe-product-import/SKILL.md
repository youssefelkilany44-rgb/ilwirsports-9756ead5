# ILWIR Safe Product Import — reusable source/rights workflow

Spec036 source owners: **A40** Firecrawl website product extraction, **A41** TikTok/Shopee seller export, **A42** Apify/open-source extraction skill, **A43** FishPilot-style unified import. Do not mint duplicate owner IDs; always read owner-43-verbatim-20261110.md and five-day-workstream-groups-20261114.md.

## Agent execution
1. Accept only authorized public product URLs. Refuse localhost/private/link-local/credentialed URLs, login/paywall/CAPTCHA bypass, and sources without commercial permission. Respect robots, terms, PII, product trademarks and images.
2. Prefer existing direct JSON-LD HTML (public site), public reader (if permitted), and existing project-linked Apify Actor (for marketplace URLs) before expensive source requests. Do not automatically invoke Firecrawl on every product URL.
3. Firecrawl is an **opt-in** importer when the operator selects it. Call server-only official **POST /v2/scrape** with **formats ["product"]**. Require server env FIRECRAWL_API_KEY and ILWIR_FIRECRAWL_IMPORT_ENABLED=1; workspace connector enabled is not proof this project is linked. Never print credentials, raw auth headers or tokenized dataset URLs.
4. Map only documented source facts: title, original brand, description/category, variant options, each variant's price + currency, public HTTPS image links and boolean inStock. Do not turn boolean availability into numeric stock. If variants differ in price, overall supplier fee is unknown. Supplier cost is not retail price.
5. Return source provenance, timestamps, confidence and failures. Existing MCP contract is **preview first, then confirm=true with same UUID request_id**; write only an inactive editable private draft. Do not publish, change ownership, create payment, fake inventories, or touch real customer sessions.
6. Before rehosting, framing, or applying ILWIR branding to outside media, require explicit photo reuse permission; without it, save draft without third-party copied photos and ask for licensed uploads. Never change another seller's product into a falsely attributed ILWIR original.
7. For seller exports, verify current official Malaysia seller template schema/category codes, images and an actual accepted test upload. An empty Ready worksheet is a validation result, not evidence of zero products.
8. Run unit negative tests (no connection, private URL, no product, inconsistent price, missing currency/rights), UI at 320/375/491, MCP staff/guest separation and real provider receipts. Do not mark PASS when provider linking, rights or external channel acceptance is still missing.

## Open-source extractor assessment (November 2026)
- **Firecrawl**: documented public-web extraction, fast `product` format. Its main server is AGPL-3.0; SDK portions MIT. Hosted API may consume credits.
- **Crawlee**: TypeScript, Apache-2.0; preferable for a separately deployed Node browser worker if truly needed, not a dependency inside Cloudflare/TanStack request workers.
- **Crawl4AI**: Python, Apache-2.0, potential separate worker. Check attribution conditions, deployment and scraping policy.
- **Scrapy**: Python, BSD-3-Clause; good for simple permitted public HTML extraction.
- **Scrapling**: Python, BSD-3-Clause; verify packaging/dependency/operational costs before choosing.
- **Apify**: existing dataset connector; use safe scoped/public or expiring signed dataset items URL, never a long-lived API token copied into UI.

## References
https://docs.lovable.dev/integrations/firecrawl
https://docs.firecrawl.dev/features/scrape
https://github.com/firecrawl/firecrawl
https://github.com/apify/crawlee
https://github.com/unclecode/crawl4ai
https://github.com/scrapy/scrapy
https://pypi.org/project/scrapling/
https://docs.apify.com/platform/storage/dataset
