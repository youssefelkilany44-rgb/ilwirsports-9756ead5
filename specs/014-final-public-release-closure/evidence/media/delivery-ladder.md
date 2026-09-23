Task:            T-014-024
Date:            2026-09-21 (Asia/Kuala_Lumpur)
Repo SHA:        59a482fc2 (impl branch) · base fe319cb6d
Deployed SHA:    fe319cb6d2fb1fecb79c0934e267e4bca3785fb9 (UNCHANGED — no publish)
Evidence class:  SOURCE + TESTED_LOCAL
Verdict:         CODE_READY — the DEPLOYED_BROWSER network half is BLOCKED(publish)

# T-014-024 — responsive delivery ladder

## The gap, stated exactly

The media skill §0 says `rehostImageToStore` rehosts bytes **as-is** — no crop,
resize or transcode. Derivatives are produced at authoring time. They never had
been, so the flagship PDP was shipping 1254×1254 PNGs of **2.1–2.6 MB each** to
every device including a 320px phone.

## The honest ladder — measured, not assumed

Each source was read for its true pixel dimensions before generating anything:

```
signal-jersey.png          1254x1254
match-kit.png              1254x1254
complete-player-system.png 1254x1254
system-accessories.png     1254x1254
```

So the named ladder splits cleanly:

| Named width | Action | Why |
|---:|---|---|
| 320 | **generated** | ≤ 1254 |
| 480 | **generated** | ≤ 1254 |
| 640 | **generated** | ≤ 1254 |
| 960 | **generated** | ≤ 1254 |
| 1280 | **refused** | would upscale a 1254 source |
| 1600 | **refused** | would upscale |
| 2048 | **refused** | would upscale |

**The three refused rungs are the task's negative control and they are refused in
code, not by omission.** `generate-media-ladder.mjs` filters with
`NAMED_LADDER.filter((w) => w <= trueWidth)` and prints the skipped set on every
run, so the refusal is visible rather than silent.

## Generated — 32 files

| Width | signal-jersey | match-kit | complete-player-system | system-accessories |
|---:|---|---|---|---|
| 320 | 25.7 / 20.7 KB | 25.1 / 20.0 KB | 24.2 / 18.6 KB | 10.7 / 7.9 KB |
| 480 | 52.0 / 41.7 KB | 51.5 / 40.9 KB | 46.3 / 35.6 KB | 19.9 / 14.4 KB |
| 640 | 87.4 / 68.6 KB | 88.3 / 67.8 KB | 75.2 / 56.7 KB | 31.2 / 21.8 KB |
| 960 | 176.8 / 131.2 KB | 180.3 / 136.6 KB | 143.1 / 103.9 KB | 64.7 / 40.6 KB |

(webp / avif. Format order AVIF → WebP → PNG fallback.)

**Delivery win, measured:** the 320px rung for `signal-jersey` is **25.7 KB**
against a **2,580,400-byte** source — a **~100× reduction** on the smallest
viewport, achieved without touching the source.

## Source immutability — verified by size, not by promise

```
signal-jersey.png           2580400   (expected 2580400)  ✓
match-kit.png               2592939   (expected 2592939)  ✓
complete-player-system.png  2441330   (expected 2441330)  ✓
system-accessories.png      2137962   (expected 2137962)  ✓
```

All four byte sizes are identical to the values measured before generation. The
script never opens a source for writing; it only reads.

## Component wiring

`ProductGallery.tsx` gained `ladderSrcSet` / `ladderSiblingOf`:

- **Hero**: AVIF source → WebP source → PNG `<img>` fallback, each carrying
  `320w 480w 640w 960w 1254w` and `sizes="(max-width: 767px) 100vw, 50vw"`.
- **Thumbnails**: pinned to the **320w** rung. They render at 64px, so shipping a
  1254px file was pure waste.
- **Non-ladder media is untouched**: a `.jpg` url yields **no** `<source>` at all,
  so no rung is ever invented for a product that has none.

The top descriptor is `1254w` — the **real** full-size sibling that already
existed and that `webpSiblingOf` resolves to. No fabricated width appears.

`webpSiblingOf` is retained and marked `@deprecated` rather than deleted, because
removing the prop would break the existing caller and both existing test files for
no functional gain. The gallery no longer reads it.

## Evidence

| Check | Result |
|---|---|
| New ladder suite | **17/17 pass** |
| Gallery regression (4 files) | **38/38 pass** |
| Never-upscale negative control | fires — asserts 1280/1600/2048 files are **absent** |
| Source preservation | byte sizes identical |
| Honest `sizes` attribute | asserted |
| Non-ladder fallback | asserted (0 sources for a .jpg) |

## What is NOT proven

The **DEPLOYED_BROWSER network measurement** — "a small variant on a 375px
viewport and a large one on desktop" — requires a published candidate. Recorded as
**BLOCKED(publish)**, not passed. The file and component facts above are local
evidence and are labelled as such.

T-014-025 (CLS/zoom measurement) consumes this work; its harness is the next
source-side item and its deployed half is likewise publish-gated.
