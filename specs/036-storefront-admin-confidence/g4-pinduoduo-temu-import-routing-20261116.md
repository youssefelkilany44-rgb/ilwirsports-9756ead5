# Spec036 G4 — Pinduoduo / Temu import-link routing (16 Nov 2026 MYT)

This is a **derived G4 implementation slice**, NOT a new owner screenshot annotation. Original owner requirement covers cross-marketplace product URL preview, Apify/Firecrawl and manual approval before creating private drafts. The baseline misclassified mobile.yangkeduo.com, pinduoduo.com, temu.com and temu.to as generic, causing direct HTML to run first and risking loss of product identity query parameters.

## Change contract
- [x] Recognize exact domain or subdomain suffixes for pinduoduo.com, yangkeduo.com, temu.com and temu.to; reject deceptive temu.com.evil.example and notyangkeduo.com.
- [x] Treat the four marketplace domains as protected; do not try naive direct HTML first. Keep the existing controlled fallback order and never fabricate fields.
- [x] Preserve original PDD/Temu product query parameters and derive an optional numeric goods_id/goodsId solely from these verified marketplace domains.
- [x] Existing optional Apify adapter can use APIFY_ACTOR_PINDUODUO or APIFY_ACTOR_TEMU when configured with a permitted actor that accepts the existing startUrls gateway contract. NO unreviewed default Actor was chosen and NO provider connection or data-extraction success is assumed.
- [x] No credentials, scheduled crawls, third-party asset rehosting, live catalog edits, stock/price invention, checkout changes or auto-publication.
- [x] Source detection, protected routing and identifier regression tests.
- [x] Full protected TypeScript/guard passed; PR #79 merged SHA 45460089ace8cdd17e730146ef9579a3cfd550fe, Lovable exact-source deploy 3e4e5189-20f5-4237-bb60-0811f16a4b73 confirmed live.
- [x] Admin source-link input/role UI acceptance at 320/375/505/768: 4/4 pass, query retained in form, Fetch disabled empty, Firecrawl CTA present, guest import hidden. No provider fetch or product write; post-deploy guest smoke 27/27 pass.
- [ ] Provider QA: actual project-linked credentials, source rights, licensed supplier fixture, accurate price/currency/variants/media provenance and rate-limit/privacy behavior remain external.

## External source verification
- Firecrawl structured product scrape (fields when available): https://github.com/firecrawl/firecrawl-docs/blob/main/advanced-scraping-guide.mdx
- Apify public PDD recommendation-feed actor (not proof single product URLs work): https://apify.com/data_dino/pinduoduo-products-scraper/api
- Independent Temu URL scraper listing (claims URL input, but not ILWIR-tested): https://apify.com/sourcelab/temu-product-scraper
- Existing Spec036 R87 Firecrawl opt-in, SSRF, image-use-rights approval and private-draft safeguards remain mandatory.
