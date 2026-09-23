# T-014-211 — RTL matrix (LOCAL half)

**Evidence class:** SOURCE+TESTED_LOCAL, browser-measured. Deployed half is
BLOCKED(OG-204).

## Scope decision: RTL IS in scope

Determined from the product's own requirements, not invented:

| Evidence | Source |
|---|---|
| `LOCALES = ["en","ms","ar","id","tr","ur","fr"]` | `src/lib/i18n.tsx:19` |
| `ar: { dir: "rtl" }`, `ur: { dir: "rtl" }` | `src/lib/i18n.tsx:48,51` (`LOCALE_META`) |
| `document.documentElement.setAttribute("dir", attributes.dir)` | `src/lib/i18n.tsx:6716` |
| `document.documentElement.dir = locale.dir` per route | `src/routes/$locale.tsx:42` |
| Locale codes are `{lang}-{country}` | `src/lib/locales.ts:288` — `` code: `${lang}-${country.country}` `` |
| Full Arabic dictionary shipped | `src/lib/i18n.tsx:2598` (`"sessions.search": "ابحث عن جلسات…"`) |

So the RTL surfaces are **`/ar-ae/*` and `/ur-pk/*`**, not `/ar/*`. That
distinction matters: `/ar` is not a locale-shaped segment, so it falls through
to the app's 404 handling and stays LTR — which is why an earlier probe of
`/ar/store` measured `dir: "ltr"` and could have been misread as "RTL is broken".

## Result: 30/30 PASS, negative control PASSED

`scripts/rtl-matrix.mjs` — 5 RTL surfaces × 6 widths (320/360/375/390/430/768):

```
{ "rows": 30, "pass": 30, "withFailures": 0,
  "rtlPagesMeasured": 30, "negativeControl": "PASSED" }
```

`rtlPagesMeasured: 30` means all 30 rows genuinely rendered `dir="rtl"` — the
harness proves it is exercising RTL, not silently measuring LTR pages.

### Checks per row

| Check | Result |
|---|---|
| `isRtl` — `documentElement.dir === "rtl"` | 30/30 PASS |
| `oneMain` — exactly one `<main>` | 30/30 PASS |
| `overflow` — no horizontal overflow | 30/30 PASS |
| `rawError` — no raw backend text | 30/30 PASS |
| `targets` — no control under 44px | 30/30 PASS |
| right-edge spill | 0 (measured, reported per row) |

### Negative control

The same checks run against the **LTR** pages of the same surfaces
(`/store`, `/sessions`, `/clubs`), where `isRtl` MUST fail. It does, on all
three. Without this, a harness that scored RTL and LTR identically would report
a perfect RTL pass while doing nothing.

## Defect found and fixed

`src/routes/$locale.$sportCity.tsx` — the "Back home" link on the locale
city/sport 404 rendered **140×40** (4px short of the minimum) on all 30 RTL
rows. Fixed to `min-h-[44px] inline-flex items-center`.

This was the *only* defect the RTL pass found. No RTL-specific directional
defect (overflow, mirroring, reversed reading order) was detected.

## Not covered

- **Deployed RTL** — OG-204.
- **Arabic/Urdu copy review** — the RTL pass measures geometry and direction,
  not translation quality. Translation coverage is a separate concern tracked
  by the i18n parity tests.
- **`ur` vs `ar` script shaping** — both render right-to-left; the harness does
  not inspect glyph shaping.

## Reproduce

```bash
node scripts/rtl-matrix.mjs --base=http://127.0.0.1:4319
```

JSON: `evidence/browser/rtl-matrix.json`
