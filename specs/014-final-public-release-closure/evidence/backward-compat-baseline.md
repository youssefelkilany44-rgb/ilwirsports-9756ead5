# Backward-compatibility baseline — re-pinned (T-014-006)

**Measured:** 2026-09-20T16:5xZ · **Class:** LIVE_DB (production, read-only)
**Method:** direct SQL against the connected production database, plus HTTP probes
against `https://ilwirsports.app` for asset resolution.
**Deployed SHA at measurement:** `735e71c7fe8a7b8b3fa81a0311336a2fa4deb53c` (== remote main)

## Why this re-pin exists

013 T112 pinned **12 products / physical=9 / power_up=3 / 4 live / 8 archived /
33 feed variants / 9 paid orders / gross 461505 cents**. `reconciliation.md` §1
recorded live as **60 orders / gross 470405 cents**. Measured now: **neither number
is right.** A gate pinned to stale figures either fails spuriously or gets quietly
relaxed; both are worse than re-pinning honestly.

## The measured baseline

| Metric | Value |
|---|---|
| products | **12** |
| kind `physical` | **9** |
| kind `power_up` | **3** |
| status `published` | **4** |
| status `archived` | **8** |
| status `draft` | **0** |
| `product_variants` rows | **45** |
| variants with `stock > 0` | **15** |
| variants with `reserved > 0` | **0** |
| `store_public_products` rows | **4** |
| orders (all) | **60** |
| orders `paid` | **9** |
| orders `pending` | **0** |
| orders `abandoned` | **51** |
| orders `refunded` | **0** |
| **gross `total_cents` (paid)** | **62930** |
| `membership_provider_subscriptions` rows | **13** |

### Corrections against the two previous figures

| Figure | Source | Status |
|---|---|---|
| 461505 cents | 013 T112 pin | **STALE** |
| 470405 cents | reconciliation.md §1 note | **STALE** |
| **62930 cents** | this measurement | **current** |

The direction of the drift matters: gross went **down**, not up. 51 of 60 orders sit
at `abandoned` and the paid set is small. Any gate asserting "gross ≥ 470405" would
have been asserting something false.

## Live PDP media resolution — all four images and the video

`ilwir-obsidian-energy` (published, `primary_media = 'video'`, 7900 cents).

| # | Asset | HTTP | Content-Type | Bytes | Dimensions |
|---|---|---|---:|---|---|
| 0 | `signal-jersey.png` | 200 | image/png | 2,580,400 | 1254×1254 |
| 1 | `match-kit.png` | 200 | image/png | 2,592,939 | 1254×1254 |
| 2 | `complete-player-system.png` | 200 | image/png | 2,441,330 | 1254×1254 |
| 3 | `system-accessories.png` | 200 | image/png | 2,137,962 | 1254×1254 |
| — | `home-kit-film.mp4` | 200 | video/mp4 | 1,368,859 | 720×1280, 15.04s |
| — | `home-kit-poster.webp` | 200 | image/webp | 26,098 | — |

All four PNGs carry valid PNG magic bytes (`89 50 4E 47 0D 0A 1A 0A`); the MP4
carries a valid `ftyp isom` header and the WebP a valid `RIFF....WEBP` header. These
are real assets, not placeholders.

**Negative control:** `.../does-not-exist-xyz.png` → **404**, so the 200s above are
real origin responses and not a catch-all.

### Alt text (as stored, production)

1. `Front view of the black, emerald and gold ILWIR SPORTS Signal Jersey`
2. `Front and back views of the ILWIR SPORTS jersey with matching shorts`
3. `ILWIR SPORTS Complete Player System kit and included accessories`
4. `Compression leg sleeves, shin guards, anti-slip socks, sports tape and drawstring bag`

Descriptive and asset-specific. No fix required.

## Defect found during this measurement — video intrinsic dimensions are NULL

| Column | Stored value | Measured reality |
|---|---|---|
| `video_width` | **NULL** | 720 |
| `video_height` | **NULL** | 1280 |
| `video_aspect` | **NULL** | 0.5625 (9:16 portrait) |
| `video_poster_url` | set | valid 26 KB WebP |
| `spin_frames` | **NULL** | — |

**Why this matters (P0-A CLS):** with no intrinsic dimensions and no CSS aspect-ratio
reserved, the player cannot reserve space before metadata loads. A 9:16 portrait video
in a landscape or square slot is exactly the shape that produces a large layout shift
on a PDP whose primary media is the video. T-014-025 requires measured CLS at six
widths; this is the most likely source of a failure there, and it is cheaper to fix
at the data + component level than to chase after measurement.

**Disposition:** handed to Wave 2 as an input to T-014-020/T-014-024/T-014-025.
Not fixed here — this task is a read-only baseline and must not mutate production data.

## Reproduction

Re-running the measurement the same day reproduces these figures. The counts are
stable; the assets are immutable brand media and were **not** deleted or recreated.

**Negative control for the gate itself:** assert a deliberately wrong count (e.g.
`products = 11`) and confirm the gate fails — a gate that cannot fail is not a gate.
