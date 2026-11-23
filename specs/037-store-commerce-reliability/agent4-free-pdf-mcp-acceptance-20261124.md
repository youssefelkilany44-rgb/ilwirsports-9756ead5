# Spec 037 — Merchant MCP real free-PDF acceptance slice (24 Nov 2026 MYT)

A new **inactive** owned digital product was created through connected live `ilwir` merchant MCP:
- ID `af7fc8ea-5a65-4c5b-8440-3eb90d4bfb45`
- Slug `25-quranic-duas-for-kids-easy-to-master`
- Title `25 Qur’anic Duas for Kids — Easy to Master (Free PDF)`
- `product_kind=digital_download`, `billing_model=free`, `price_cents=0`, `inventory_policy=unlimited`, `delivery_method=download`, `payment_policy=none`.
- Edited through audited `store_update_product_draft` preview/confirm, adding six source-checked FAQs, five ILWIR pillar interpretations and metadata. Audit ID `0cb10092-2859-412f-af4b-4b7c2f9b0301`.
- Saved private product-page three-panel draft with hero, 3-2-1 memory method and contents. Draft ID `923e28ab-047a-4d6a-a14d-3cc26ab0d981`.
- Publish preview correctly blocks with `missing_image` and `missing_asset`. Do not bypass.
- Source PDF is the owner's 30-page `Quranic_Duas_for_Kids_Easy_to_Master.pdf`, verified as A4/30 pages/215,025 bytes. Signed private digital upload grant was issued but **actual upload failed due the ChatGPT container's lack of network/DNS access**. No file attachment or public listing may be claimed.
- Image-gen request failed; only truthful source PDF page previews were rendered. Assets remain unattached and are not a substitute for licensed hosted images.

## New MCP source repair
Live `admin_get_product_detail` incorrectly reported `has_price=false`, `in_stock=false` for free digital and live `admin_diagnose_product` reported `price_myr=warn` and "Out of stock". Source changed in `admin-get-product-detail.ts`, `admin-diagnose-product.ts` with shared `_product-readiness.ts`, verifying the actual current `product_digital_assets` row. A declared zero FREE price is valid, but without a current private asset the file is still not deliverable. Physical stock/preorder rules remain distinct.
- Focused tests `src/test/037-mcp-free-digital-readiness.test.ts`: 5/5 PASS, plus staged full guards to be recorded separately.
- The current live create tool advertises `trace_id` in its schema yet returns `[invalid_product]` for that field. Retrying once without `trace_id` succeeded. The newer source strips the transport-only trace ID already; Agent 5 must prove this after deploying that SHA, not claim current live parity.

## Required next steps
1. Supply the actual PDF from a filesystem accessible to authenticated upload (or a rights-approved direct HTTPS source URL). Request a NEW signed grant; upload via PUT, then attach `storage_path` with `store_attach_digital_asset` and audit/read-back.
2. Attach >=1 compliant, owned image (product-media-standard: 4:5, minimum 1200px edge, alt text, optimized WEBP/AVIF). Verify preview, secure rehosting and rights.
3. Re-run publish readiness, owner-approved confirm, real Free/Guest/Plus/Pro/Elite entitlement/download/retry tests before asserting a live link works.
4. Migrate reviewed Agent 4 source via approved GitHub/CI/Lovable release; UCP and new section tools are NOT remotely deployed yet. Keep payment/financial migrations separate.
