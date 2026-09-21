# T-014-092 — Trust sweep

**Evidence class:** SOURCE+TESTED_LOCAL. The task's runtime proof is
DEPLOYED_BROWSER, blocked by **EG-201** (CI runner dead) / **OG-204** (no
published candidate). The sweep itself ran against source and the **local**
build; the deployed pass is not claimed.

**Harness:** `scripts/trust-sweep.mjs` — two modes plus a negative control.

## What it looks for

| Class | Meaning |
|---|---|
| `RAW_BACKEND_ERROR` | provider/DB error text that must never reach a user |
| `PLACEHOLDER` | scaffolding (lorem, dummy, `[object Object]`, `NaN`) that must never ship |
| `FAKE_SUCCESS` | a success claim on a surface that did not succeed |
| `FAKE_PREMIUM` | premium/perk claims needing a backing capability |

## Negative control (planted defects must be caught)

A fake success string, a raw `PGRST301`, and a lorem line were planted in
source **and** in rendered text. All three classes were caught, and a genuine
success surface was **not** false-flagged for its own claim:

```json
{ "negativeControl": "PASSED",
  "grepCaught": { "rawError": true, "placeholder": true },
  "domCaught": { "fakeSuccess": true, "rawError": true, "placeholder": true },
  "successSurfaceFalsePositive": false }
```

## Grep sweep — 1,578 files, 59 raw hits, 0 defects

Raw hits are not defects: error codes are legitimately **compared**, comments
legitimately **name** them, `NaN` is a numeric fallback, and `example.com`
inside an input placeholder is a hint. Every hit is triaged; anything the
classifier cannot place lands in `REVIEW`, which is the bucket a human must
clear. **REVIEW is empty** — that is the claim, not the raw-hit count.

| Bucket | Count |
|---|---|
| COMMENT | 19 |
| ERROR_HANDLING | 16 |
| NUMERIC_FALLBACK | 11 |
| ADMIN_OR_DEV_SURFACE | 5 |
| INPUT_ATTRIBUTE | 4 |
| VALIDATION_HINT | 2 |
| DETECTOR_LIST | 2 |
| **REVIEW** | **0** |

Two of the most suspicious-looking hits are in fact **anti-fake defences**:
`src/lib/qr-validator.ts:43` keeps `example.com`/`lorem` in a `SUSPICIOUS_TOKENS`
list so payment QRs embedding them are rejected, and
`src/lib/article-validator.ts:37` bans `lorem ipsum` in published articles.

## DOM sweep — 7 surfaces, 0 findings

`/`, `/store`, `/profile`, `/orders`, `/cart`, `/checkout`, `/admin` at 375px,
rendered text scanned for all four classes. **0 findings.** Sanity-checked that
the text is real (960 chars of genuine store copy on `/store`), so the zero is
a pass, not an empty page.

## Cross-checks with the other harnesses

- **Dead buttons:** `scripts/ux-audit.mjs` reports **0 dead controls** across
  28 surface×width×theme measurements — the same class this sweep would catch
  as a dead button. Two harnesses, same verdict.
- **Raw backend errors:** 0 in rendered text here and 0 in
  `store-matrix.json` (`rawError` PASS on all 49 rows).

## Findings to ticket (not trust violations, but honesty gaps)

None in the four classes. The `REVIEW` bucket is empty, which means no
user-facing text in source or in the rendered local build is a raw backend
string, scaffolding, fake success, or unbacked premium claim.

## Not covered (named)

- **Deployed surfaces** — EG-201/OG-204. The deployed sweep is the task's
  runtime proof and remains blocked.
- **Admin surfaces beyond `/admin` login** — 24 admin surfaces require an
  authenticated admin session against real data (OG-204).

## Reproduce

```bash
node scripts/trust-sweep.mjs --negative-control
node scripts/trust-sweep.mjs --mode=grep
node scripts/trust-sweep.mjs --mode=dom --base http://127.0.0.1:4319 \
  --surfaces "/,/store,/profile,/orders,/cart,/checkout,/admin"
```

JSON: `evidence/browser/trust-sweep-grep.json`, `evidence/browser/trust-sweep-dom.json`
