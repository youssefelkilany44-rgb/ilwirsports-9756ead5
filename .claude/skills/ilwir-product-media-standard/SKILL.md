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

## 9. Acceptance matrix (FD-2 — run this before claiming a gallery ships)

Each row is a behaviour, how to measure it, the pass condition, and the negative
control that proves the check can fail. A row with no failing negative control has
not been tested.

| # | Behaviour | How to measure | Pass condition | Negative control |
|---|---|---|---|---|
| 1 | **Still heroes over video** | Load a product with `primary_media='video'` and ≥1 still; inspect the first painted frame | Hero is an `<img>`, not a `<video>` | Product with **only** a video still renders a working hero (no empty box) |
| 2 | **Video stays discoverable** | Count rail buttons vs media items | Rail contains a video thumb **plus** every still; tapping the thumb shows the film | Removing the video thumb must make the count assertion fail |
| 3 | **All media reachable at 320px** | Set viewport to 320; count reachable thumbs | Every item reachable; if the rail clips, an overflow signpost is visible | Widen until nothing clips → signpost must be **absent** |
| 4 | **Arrows clamp, never inert** | At index 0 and at last index, read `disabled` | `prev` disabled at 0; `next` disabled at last; both enabled mid-set | A single-image product hides rail + arrows + counter and still renders |
| 5 | **Arrows are desktop-only** | At 375px, check arrow visibility | Arrows hidden on mobile (swipe + rail carry it); visible ≥ `md` | Asserting `hidden md:inline-flex` catches a width-blind regression |
| 6 | **Package focus, no reset** | Select a package **with** distinct media, then one **without** | With media → focuses it; without → **keeps the current frame** | A package with no media must never blank or reset to image 1 |
| 7 | **Zoom loads real resolution** | Compare zoom asset bytes/dimensions to the inline frame | Zoom asset is strictly larger, or the UI honestly declares no higher-res source | A 512 thumbnail scaled up must fail the dimension comparison |
| 8 | **CLS = 0** | Measure at 320/360/375/390/430/768/desktop with a named tool | CLS = 0 at every width | Remove one aspect-box reservation and confirm CLS becomes **non-zero** |
| 9 | **Adjacent preload, lazy rest** | Network panel per width | Hero may be `eager`; adjacent frames preload; others `lazy` | A 375px viewport must NOT download the desktop-sized hero |
| 10 | **Touch targets ≥44px** | Measure every gallery control | ≥44px on touch surfaces | A 36px control must fail the measurement |
| 11 | **Reduced motion** | Emulate `prefers-reduced-motion: reduce` | No autoplay, no scroll animation; viewer still opens | Asserting `motion-reduce:` classes catches a regression |
| 12 | **Alt text is asset-specific** | Read every `alt` | Describes that asset, not a generic title | Repeating one alt across four images must fail the uniqueness check |

### Intrinsic dimensions are part of the contract

`video_width`, `video_height` and `video_aspect` must be **populated** for any
product whose `primary_media` is `video`. A NULL set cannot reserve space before
metadata loads, which is the most likely source of a non-zero CLS on a
video-primary PDP. Measured on 2026-09-20: the live flagship's film is
**720×1280 (9:16)** while all three columns are **NULL** in production. Treat
"aspect columns NULL on a video-primary product" as a **review-gate failure**, not
a cosmetic gap.

### Evidence discipline

Source-shape and unit tests prove the component contract. They **never** prove
deployed behaviour. A gallery row is `VERIFIED` only with `DEPLOYED_BROWSER`
evidence at the widths named above on a published SHA; until then it is
`CODE_READY` and must be reported as such.
