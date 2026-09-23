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

## 9. Founder acceptance matrix (locked 2026-09-20)

§7 states what the gallery *does*. §9 states how each behaviour is **proven**.
A reviewer must be able to run this column-by-column without reading a spec.

Measure at **320 · 360 · 375 · 390 · 430 · 768 + desktop**, in light and dark,
LTR and RTL.

| # | Behaviour | How to measure | Pass condition | Negative control |
|---|---|---|---|---|
| 9.1 | Still hero, always | Load a product with `primary_media = "video"` | First painted frame is an `img`, not a video surface | Video-only product still renders a working gallery, no empty hero box |
| 9.2 | All media discoverable | Count thumbnails vs media length | Every item reachable from the rail | Single-image product hides rail, arrows and counter |
| 9.3 | Overflow signposted | Shrink until the rail must clip | A visible count or overflow affordance appears | Signpost must actually appear at some width, or it is untested |
| 9.4 | Swipe / snap | Touch drag on a real device or emulation | Snaps to one frame per gesture, no half-states | A fast flick does not skip two frames silently |
| 9.5 | Desktop arrows | Load desktop layout | Prev/next present; disabled at first/last, not silently inert | At index 0 prev is `disabled`; RTL inverts direction |
| 9.6 | Counter | Any multi-media product | Active index and total always visible | Counter hidden when only one item |
| 9.7 | One media model | Product with 4 images + 1 video | Image and video occupy the same sequence, same controls | Video position change does not break index math |
| 9.8 | Video never locks hero | `primary_media = video` | Video reachable but never the mandatory first frame | — see 9.1 |
| 9.9 | Tap fullscreen | Tap the hero | Overlay opens with focus trap + scroll lock | Background does not scroll behind the overlay |
| 9.10 | Pinch zoom | Two-finger pinch in overlay | Scales smoothly, clamped at sane min/max | Pinch while unzoomed does not trigger navigation |
| 9.11 | Double-tap zoom | Double-tap in overlay | Toggles zoom at the tapped point | Double-tap does not fire two single-tap actions |
| 9.12 | Pan while zoomed | Drag while zoomed | Pans the image only | Drag while **unzoomed** navigates, never pans |
| 9.13 | Keyboard arrows | Focus gallery, press ←/→ | Moves one frame per press | Arrow keys do not scroll the page instead |
| 9.14 | Escape / back closes | Esc, and browser back | Overlay closes, focus returns to the invoking control | Back does not exit the PDP entirely |
| 9.15 | Reduced motion | `prefers-reduced-motion: reduce` | Transitions reduced or removed; nothing auto-animates | Feature still fully usable, not disabled |
| 9.16 | Preload adjacent | Network panel while navigating | Next/prev frames already fetched | Non-adjacent frames are **not** eagerly fetched |
| 9.17 | Package → media focus | Select each package | Gallery focuses that package's media where it exists | Package with **no** media keeps the current frame; never blanks, never resets to 0 |
| 9.18 | No layout shift | CLS measurement per width | CLS = 0 | Remove one aspect reservation and confirm CLS becomes non-zero |
| 9.19 | Correct alt text | Inspect each frame | Describes the specific media, not the product name repeated | Decorative-only elements are not given redundant alt |
| 9.20 | Sources immutable | Compare stored source bytes before/after | Byte-identical; derivatives sit beside, never replace | A derivative never overwrites its source |
| 9.21 | Delivery ladder present | Network panel at 375px vs desktop | Small variant on mobile, large on desktop | **No derivative exceeds the genuine source resolution** |
| 9.22 | Zoom resolution sufficient | Compare zoom asset px/bytes to inline frame | Strictly larger, or the UI honestly declares no higher-resolution source | A 512 thumbnail scaled up is a **fail**, not a partial pass |

### 9.23 External practice, consulted before locking this matrix

- Baymard: ~93% of desktop ecommerce sites offer image zoom, so its absence
  reads as breakage; but ~25% of sites provide **insufficient** resolution,
  and a grainy enlargement is *worse than no zoom* because the thumbnail
  invited the exploration. This is why 9.22 fails rather than half-passes.
- Baymard: truncated or hidden thumbnails must be signposted, or users never
  discover the remaining media — the entire justification for 9.3.
- Baymard: provide at least three thumbnails and cover distinct image *types*
  (in-scale, textural close-up, in-use) rather than three near-identical angles.
- Baymard: product **video placement** is among the most commonly mishandled
  PDP elements — the basis for 9.1 and 9.8.
- Shopify: serve multiple sizes via `srcset` so phones never download
  desktop-sized files — the basis for §6 and 9.21.

### 9.24 What this matrix cannot prove

It cannot prove a **source master exists** at the resolution §2 asks for. A
gallery can pass all 22 rows while shipping four 900px images, because the
component is not the constraint — the asset library is.

When the delivery ladder or zoom master is missing, record it as **catalog
debt on the draft** (§8) and say so plainly. Never present a ladder that was
not generated, and never upscale to manufacture one.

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
