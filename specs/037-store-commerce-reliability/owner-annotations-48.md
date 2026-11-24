# Spec 037 — Owner annotations A32–A48 (24 November 2026)
Source: owner's 17 numbered mobile browser annotations, 412 × 893 viewport. All remain open until implementation and evidence; do not mark done on commit alone. A32 corresponds to comment 1, A48 to comment 17. Earlier A01–A31 remain tracked separately.
| ID | Comment | Required outcome | Acceptance | Status |
|---|---:|---|---|---|
| A32 | 1 | Entire product image visible, consistent media standard; MCP gives dimensions | 4:5 master 1600×2000, no clipping of text or subject, all breakpoints, uploader guidance | OPEN |
| A33 | 2 | Accessible high-conversion gallery | Swipe, thumb selection, zoom, counter, no overflow, video-to-still return | OPEN |
| A34 | 3 | Share feedback | Press/focus/copy/native share success and failure states; no fake success on cancel | OPEN |
| A35 | 4 | Type-specific features | PDF never displays apparel claims; only verified facts for each SKU | OPEN |
| A36 | 5 | Readable product intelligence | Structured facts, succinct paragraphs/bullets, consistent icons, no invented specs | OPEN |
| A37 | 6 | Product-specific ILWIR pillars | Editable truthful per-product copy; no apparel slogans on PDFs or XP; MCP understands fields | OPEN |
| A38 | 7 | Contextual purchase steps | Free digital, paid digital, physical, power-up, mixed, membership, external, service and bundle paths use correct requirements | OPEN |
| A39 | 8 | Premium free CTA | Clear Free / get free access, loading/claimed/error, no false payment/shipping or repeated claims | OPEN |
| A40 | 9 | Relevant post-purchase recommendations | Exclude purchased item, unavailable/draft items; rank related eligible/new products; no misleading urgency | OPEN |
| A41 | 10 | Stable receipt layout | No white flash, transparent overlay or layout jump; opaque surface, safe-area padding | OPEN |
| A42 | 11 | Type-specific order passport | Digital access first; optional receipt link/QR scoped and safe; physical tracking only for physical fulfillment | OPEN |
| A43 | 12 | Mobile receipt QA | All states and inputs/outputs tested at 320/375/390/412/768/1440, keyboard and touch | OPEN |
| A44 | 13 | Honest confirmation | Free claim not called payment; paid only with verified payment, pending/failed/refunded truthful; reduced motion | OPEN |
| A45 | 14 | No receipt flashing | No flashing/continuous shimmer; stable bottom nav and recommendations; reduced motion | OPEN |
| A46 | 15 | Aligned catalog cards | Identical aspect ratio/card geometry, fixed title line slots, readable category labels, no raw i18n keys | OPEN |
| A47 | 16 | Jersey featured hero | Prefer valid owner-selected active jersey; no PDF with jersey slogan; complete image safe composition | OPEN |
| A48 | 17 | Store-wide premium design and agent editing | MCP read/preview/confirm product sections and media guidance, responsive storefront, settings/payment contract, test coverage | OPEN |

## Shared implementation requirements
- Maintain existing obsidian/gold identity; use solid readable surfaces and restrained 150–200ms interaction feedback, 44px targets, visible focus, contrast, no artificial flash. Respect reduced motion. Never invent reviews, urgency, materials or product features.
- Media: keep existing 1600×2000 4:5 master (short edge >=1200, WebP/AVIF <=1.5 MB); fit entire product/poster in PDP and listing frame; use letterboxing or intentional safe padding rather than cutting text. Product video: intentional poster, controls, no surprise audio, no autoplay under reduced motion. Alt per frame. Use genuine source assets; do not upscale to pass a gate.
- Product types and fulfillment must come from canonical product/quote/order authority, not title inference. Handle free/paid digital downloads, license codes, power-ups, memberships, physical (size/stock/ship/preorder), bundles/mixed, services and external offers according to supported actual schema; unsupported paths explicitly unavailable. No payment method or stock changes by presentation logic. Free claims use existing idempotent entitlement flow, no provider charge. Guest/auth, repeat claim, pending/cancel/refund, missing/revoked/expired file, download limits, order access, checkout and payment settings must retain server truth.
- For the actual Duas PDF: 25 duas, 30 pages, Arabic with tashkeel, beginner pronunciation aid, English meanings, five levels, 3-2-1 routine and spaced review. Never promise pronunciation mastery. Preserve source text and licensed media.
- Merchant MCP: audit discovery and tool schema; surface section fields and media requirements via create/update/draft/readiness tooling, preview/confirm edits through existing authority, staff authorization/audit, do not change prices/payment policy implicitly. Publish readiness and the public PDP must agree. No Google Drive required.
- Evidence: exact commit, tests, screenshot/viewport and live deployment; distinguish source complete, test pass, deployed, live accepted. No GitHub Actions reliance. Necessary reviewed SQL only through Lovable; no real charges or insecure bypass.

## Research/skill baseline
UI/UX Pro Max installed skill: design system and UX search executed 24 Nov; use accessible contrast, 44px targets, stable spacing and reduced motion; avoid its heavy glass/morphing suggestion for this owner's no-flashing requirement.
- https://help.shopify.com/en/manual/products/product-media/product-media-types — consistent media dimensions; ILWIR retains its existing 4:5 convention.
- https://baymard.com/research/mcommerce-usability — mobile gallery and cross-sell relevance.
- https://www.w3.org/WAI/WCAG22/Techniques/css/C39 — motion preference.

## Implementation checkpoint (24 Nov, source only)
- A32–A39, A41–A42, A44–A47: initial shared presentation and receipt fixes implemented; awaiting deployed browser acceptance.
- A40: download-receipt rail ranks same delivery type, then other eligible merchandise before unrelated XP; retains purchase exclusions and catalogue order within rank. Other receipt kinds and recommendation settings still need acceptance.
- A43/A48: remain OPEN; all viewport, payment/settings, and live merchant MCP checks are not complete.
- 9 targeted test files: 115/115 passed. Additional mapper suite: 14/14 passed (6 merchandising tests rerun, not counted twice).
- Live read via Lovable confirmed the Duas product has its five authored pillars but no metadata.benefits. Fixed client mapper dropping pillars, FAQ, image IDs and alt. No production DB writes required for these code changes.
- Live merchant MCP echo failed internally before release; connector verification is still OPEN.
- Full TypeScript check and live deployment must be verified separately.

## Follow-up annotations A49–A50 (24 Nov)
- A49: user-supplied emerald/gold Duas promotional artwork becomes primary thumbnail and social image, retain original PDF cover and preview pages. 4:5 WebP, preserve text and original resolution disclosure; source is 1122×1402, resized rendition must not be treated as a genuine high-resolution source. Asset upload / primary ordering and live acceptance remain open.
- A50: native share supplies canonical URL once; clipboard/manual share appends it once; no raw storage image URL. Use canonical page OG image for social previews. Source fixed; acceptance pending live WhatsApp preview.
