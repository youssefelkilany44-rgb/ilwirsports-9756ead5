Task:            T-014-025
Date:            2026-09-21 (Asia/Kuala_Lumpur)
Repo SHA:        e2cf3e053 (impl branch) · base fe319cb6d
Deployed SHA:    fe319cb6d2fb1fecb79c0934e267e4bca3785fb9
Evidence class:  DEPLOYED_BROWSER (baseline) · harness = SOURCE
Verdict:         HARNESS_READY · BASELINE MEASURED · candidate half still to measure

# T-014-025 — CLS + zoom measurement harness

## Why this exists

013 T124 was never measured. Baymard finds ~25% of sites fail resolution/zoom
sufficiency, and a grainy enlargement is worse than none because the thumbnail
invited the exploration. This harness measures both halves on a real browser.

## Harness

`scripts/measure-pdp-cls-zoom.mjs` — real Playwright, seven viewports
(320/360/375/390/430/768/1440). Per width it records:

- **CLS** from the browser's own `PerformanceObserver` — not estimated
- **top-3 shift attribution** (tag, testid, class, `previousRect → currentRect`,
  text) because a bare number is not actionable
- **inline image** intrinsic pixels actually fetched
- **zoom image** intrinsic pixels fetched when the viewer opens
- every image response's true pixel dimensions, decoded from magic bytes
  (PNG IHDR / WebP VP8X,VP8,VP8L / AVIF ispe / JPEG SOF)

## Browser honesty

The first run **failed** with `PLAYWRIGHT_LAUNCH_FAILED` — the bundled
`chromium_headless_shell-1228` aborts with *"Invalid file descriptor to ICU data
received"*. The script refused to continue and printed the evidence-README rule:
do **not** substitute a CDP run and call it a Playwright pass.

A newer `chromium-1243` directory exists but `chrome.exe` is absent from it
(`Executable doesn't exist`). The working browser is **real Chrome 153.0.8010.48**,
so the harness now walks a launch chain (`chromium` → `chrome` → `msedge`) and
**records which one won in the JSON**, because "measured on Chrome 153" is a
different claim from "measured on bundled Chromium".

## Deployed baseline — MEASURED, and it is bad

`https://ilwirsports.app/product/ilwir-obsidian-energy` — note the PDP route is
`/product/<slug>`, **not** `/store/<slug>` (which 404s).

| Width | CLS | vs Google "good" (<0.1) | inline image |
|---:|---:|---|---|
| 320 | 0.0055 | ok | — |
| 360 | 0.0526 | ok | 0×0 |
| **375** | **0.2104** | **FAIL** | 720×1280 |
| **390** | **0.2083** | **FAIL** | 720×1280 |
| **430** | **0.2052** | **FAIL** | 720×1280 |
| **768** | **0.1473** | **FAIL** | 720×1280 |
| 1440 | 0.0221 | ok | 720×1280 |

**Every common phone width fails**, most around **0.21 — double the 0.1
threshold and above the 0.25 "poor" line at the top end.** This is a measured
production defect, not an estimate.

### Shift attribution at 375px

```
0.1571  DIV  "ILWIR EditionPopular this monthILWIR Obs…"   rect 445 -> 712
        DIV  "Tap to unmute" overlay                        rect 376 -> 643
        P    "Be the first to represent…"                   rect 605 -> 0
0.0524  DIV  radial-gradient hero backdrop                  rect 105 -> 57
0.0006  H1   "ILWIR SPORTS"                                 rect 445 -> 442
```

The dominant shift is a **267px downward jump** of the buy-box content
(`445 → 712`) in the same frame as the **"Tap to unmute"** video overlay moving
`376 → 643`.

### This corroborates T-014-020 with numbers

The measured inline hero is **`home-kit-poster.webp` at 720×1280** — the
**portrait video poster**, not a still. Production confirms the T-014-020 defect:
the flagship's first painted buying visual is a **9:16 video frame inside an
`aspect-square` container**, and the unmute chrome over it is the shifting
element. The task called this "hiding the merchandise behind autoplay video";
the numbers now show it is also a **CLS driver on every phone width**.

The gallery container is already `aspect-square w-full` and the stills are
1254×1254, so a **square still in a square container cannot shift** — the fix for
T-014-020 is also the CLS fix. That is a hypothesis with a mechanism, and it stays
a hypothesis until the candidate is measured.

### Zoom

`zoom = n/a — no viewer control found` at every width, because the deployed build
predates my Wave-2 viewer testids. The harness now also probes
`button[aria-label*="full-screen"]` / `[role="dialog"]` so it works against the
candidate. **The deployed zoom half is therefore UNMEASURED, not passed.**

## What this task still owes

The **candidate** measurement (local preview now; deployed after owner publish).
Both are recorded with the browser identity and the SHA, and neither is inferred
from this baseline.
