---
name: ilwir-product-importer
description: One-link product import for ILWIR Sports store — scrape a product URL, crop to 512×512 WebP, rehost on Supabase Storage, and land a DRAFT in the catalog. Use when Yusuf says "import this product" or drops a product link.
---

# ILWIR Product Importer

Imports an external product page into the ILWIR store as a **DRAFT** (never
auto-publishes — publication requires complete catalog truth per repo AGENTS.md).

## Pipeline

1. **Scrape one link** → server fn `importProductFromUrl` in
   `src/lib/product-import.functions.ts`
   - SSRF-guarded (`@/server/ssrf-guard`, blocks private IPs), 8s timeout
   - Parses JSON-LD → OG/Twitter meta → first `<img>` fallback
   - Never throws on parse failure; returns partial + `degraded` flag
2. **Image normalize** → `rehostImageToStore` (same file)
   - Download remote image, convert/crop to 512×512 WebP
   - Upload to PUBLIC `store-assets` bucket, return permanent URL
   - Source-site removal can never break the listing afterwards
3. **AI polish (optional)** → `polishProductCopy` via Lovable AI gateway
   - Rewrites title/description into clean on-brand copy; 429/402 mapped
4. **Land as draft** → admin reviews in Admin → Store before publishing

## Gates

- All three fns are staff-gated: `assertStaff` allows `admin | store_manager`.
- Imports NEVER publish, charge, or push channel feeds.
- Media ingestion dedupes by content hash (media_library.py convention on the
  WhatsApp side shares the same rule).

## Usage

```
User: import https://example.com/product/x
Agent: call importProductFromUrl { url } → review fields →
       rehostImageToStore { url } → attach asset → save draft
```
