---
name: ilwir-product-media-standard
description: Permanent ILWIR SPORTS product-media standard — source-master rules, primary/apparel/detail/zoom masters, AVIF/WebP responsive delivery ladder, and the gallery contract ProductGallery enforces. Use when adding, importing, shooting, or reviewing any store product image or video.
---

# ILWIR Product Media Standard

Permanent catalog truth for every product image/video. Future products are
data, not custom code: media that meets this standard drops into
`ProductGallery` with zero component changes.

## 0. Pipeline reality (read before promising anything)

- `rehostImageToStore` (`src/lib/product-import.functions.ts`) rehosts source
  bytes **as-is** to the public `store-assets` bucket (8 MB cap, SSRF-guarded,
  staff-gated). It does **not** crop, resize, or transcode.
- `ProductGallery` (`src/components/store/ProductGallery.tsx`) renders a
  `webpSiblingOf(url)` sibling when present, lazy-loads non-hero frames,
  preloads adjacent frames, and never shifts layout (fixed aspect, no CLS).
- Consequence: responsive variants and zoom masters are produced at
  **authoring/import time** (admin flow, media tooling), not at render time.
  Never claim the pipeline generates them automatically.

## 1. Source master (non-negotiable)

- Never upscale. Preserve the original file alongside every derivative.
- sRGB. No fake product geometry (no stretching, no AI-extended edges that
  invent product shape).
- Keep the highest-resolution genuine source available.

## 2. Primary product master

- Preferred delivery master: **2048 × 2048 minimum**.
- Keep ~3000 × 3000 source when truly available (never upscale into it).
- Clean light/neutral background; product occupies ~75–90% of frame.
- Merchant primary image: no promo overlays, no watermarks, no text badges.

## 3. Apparel model masters

- **1800 × 2200 (9:11)**: front, back, and side/fit where relevant.
- Same background/grade discipline as the primary master.

## 4. Detail masters

- Crest/logo, fabric, sleeve, collar, print, package contents, and a size
  guide where appropriate.
- Long edge **≥ 2048** whenever the source allows.

## 5. Zoom discipline

- Browser zoom loads a genuinely higher-resolution asset (2500–3000+ source),
  never a 512 thumbnail scaled up.
- If no high-resolution source exists, the viewer still opens (pinch,
  double-tap, pan) but must not pretend detail that is not there.

## 6. Generated delivery ladder

Responsive derivatives in AVIF (preferred) / WebP, widths:

`320 · 480 · 640 · 960 · 1280 · 1600 · 2048`

Keep the source JPEG/PNG. Serve via `srcset`/`sizes`; hero frame may be
`eager`, everything else `lazy`. Derivatives are named as predictable
siblings so `webpSiblingOf` resolves them without catalog edits.

## 7. Gallery contract (ProductGallery — do not regress)

swipe · thumbnails (buttons with `aria-pressed`/`aria-current`, never
dots-only) · counter · video/360 paths preserved · fullscreen viewer ·
pinch + double-tap zoom (pan only when zoomed, nav only when unzoomed) ·
keyboard arrows · Escape/back closes · focus trap + scroll lock + safe-area ·
`prefers-reduced-motion` respected · no CLS.

## 8. Review gate

A product image set ships when: source master archived → primary meets §2 →
apparel/detail per §3–§4 → delivery ladder per §6 exists → gallery contract
per §7 passes at 320/375/430 + desktop. Missing rungs are recorded as catalog
debt on the draft, never silently waived.
