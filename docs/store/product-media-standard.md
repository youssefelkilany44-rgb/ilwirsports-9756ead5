# ILWIR Store Product Media Standard (FR-B05)

Minimum bar for any product image that can go live. Anything below this is
catalog debt on the draft — never silently waived, never upscaled into
compliance. The permanent master rules live in the
`ilwir-product-media-standard` skill; this file is the shippable checklist
the tooling enforces.

## 1. Main image

- **1600 × 2000 (4:5)**. Portrait master; the PDP hero and share cards assume it.
- Clean, neutral background. No promo overlays, no watermarks, no text badges
  on the merchant primary image.

## 2. Resolution floor

- Every publishable image: **short edge ≥ 1200 px**.
- Higher masters (2048+ long edge, apparel 1800 × 2200, detail/zoom per the
  skill) are preferred and recorded as strengths, not requirements.

## 3. Format and weight

- Deliver **WebP or AVIF**, each file **≤ 1.5 MB**.
- JPEG/PNG/GIF are accepted legacy deliverables; SVG/BMP/TIFF are refused
  for product photos (no photo semantics, no dimension contract).

## 4. Alt text

- Every image carries specific alt text describing that frame — never the
  product name repeated, never empty on a meaningful photo.

## 5. Where it is enforced

| Gate | Rule | Refusal code |
|---|---|---|
| `evaluatePublishReadiness` (`src/lib/store-product-truth.ts`) | ≥1 image; every image with alt; deliverable format (judged from the URL extension only — extensionless CDN URLs are not judged) | `missing_image`, `missing_alt`, `bad_image_format` |
| `validateProductImage` (`src/lib/admin.functions.ts`) | Reachability, size, PNG/JPEG dimension parse, OG fitness | inline errors/warnings |
| Admin media panel (`-product-dialog.tsx`) | Standard summary next to the uploader | — |
| MCP `attach_product_media_with_confirmation` | Description carries the standard summary | — |

Dimensions and bytes are verified at validation/upload time (`validateProductImage`
fetches and parses headers). The publish gate judges only what the catalog row
can prove offline: presence, alt, and format. A row that cannot prove a rule
is not failed for it.
