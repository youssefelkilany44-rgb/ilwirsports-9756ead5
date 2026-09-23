# T-014-091 — Six-width browser matrix for store surfaces

**Evidence class:** SOURCE+TESTED_LOCAL — a **LOCAL** build
(`targetKind: "LOCAL"` in the JSON), never labelled deployed. The task's runtime
proof is DEPLOYED_BROWSER, blocked by **EG-201 / OG-204** (no published
candidate; deployed `fe319cb6d` predates this work). That half is **not** claimed.

**Harness:** `scripts/store-matrix.mjs` — 7 widths × 7 surfaces = **49 rows**,
0 unreachable, plus a 9-second skeleton pass and a reduced-motion pass.

## Environment limitation (recorded, not hidden)

The local Cloudflare Worker has **no Supabase env vars**
(`Missing Supabase environment variable(s): SUPABASE_URL,
SUPABASE_SERVICE_ROLE_KEY`), so data-driven states — product rows, order
history — **do not render locally**. What this matrix validates is the
**shell**: structure, navigation, overflow, targets, raw errors, skeletons.
Data-driven acceptance stays chained to the deployed pass (OG-204).

## Results

| Check | Result |
|---|---|
| exactly one `<main>` | **0 failures / 49 rows** |
| zero horizontal overflow | **0 failures / 49 rows** |
| no raw backend error string | **0 failures / 49 rows** |
| bottom nav intact (mobile, customer surfaces) | **6 failures** — all `/profile` |
| touch targets ≥ 44px | **20 rows with findings** |
| no indefinite skeleton (9s pass) | **PASS** — `/store` and `/` both 0 animating at 9s |
| reduced motion (`prefers-reduced-motion: reduce`) | **PASS** — renders, one `<main>` |

23 of 49 rows pass every structural check; 26 carry a targets or nav finding.

### Touch-target findings (WCAG 2.5.8) — real, consistent with T-014-140

| Surface | Sample offenders | Widths |
|---|---|---|
| `/` | `34x18 a About`, `45x18 a Contact`, `40x18 a Privacy`, `36x36 div` | 6 of 7 |
| `/checkout` | `101x34 a "Sign in"` | 7 of 7 |
| `/admin` | `206x36 input` ×2, `206x36 button "Sign in"`, `206x36 button "Continue with Google"` | 7 of 7 |

These are the same class of defect the T-014-140 auditor found independently
(`src/components/home/HomeIntro.tsx:77-80` legal links carry no tap sizing).
Two independent harnesses agreeing on the same offenders is the cross-check.

### Bottom-nav finding

`/profile` at all six mobile widths renders the **signed-out auth gate** and
**drops the bottom tab bar entirely** (`navCount: 0`). A customer on that
screen loses tab navigation — browser-back is the only way out. Every other
customer surface keeps a fixed bottom nav (75px tall, anchored to the viewport
bottom). `/admin` is exempt by design (console surface, not part of the tab
shell) and is reported `N/A`, not a failure.

## Negative control

The harness was pointed at a deliberately broken page — no `<main>`, a 900px
body in a 375px viewport, a 20px button, a raw `PGRST301` string, and a pulsing
skeleton. **Every check failed**, as required:

```json
{ "negativeControl": "PASSED",
  "failures": { "oneMain": true, "overflow": true, "rawError": true, "targets": true, "skeleton": true },
  "verdicts": { "oneMain": "FAIL(0)", "overflow": "FAIL(900>375)", "rawError": "FAIL(2)",
                "targets": "FAIL(1/1)", "skeletonAt1s5": 1 } }
```

Two harness bugs were caught and fixed by the controls while building this:

1. `querySelector("nav")` picked the first `<nav>` in the DOM — a static
   footer link list — and flagged **18 rows** whose bottom nav was fine. The
   selector now finds the `position: fixed` nav anchored to the viewport bottom.
2. A skeleton still animating at the 1.5s settle was scored a failure, but
   locally queries settle around 8s (no Supabase env). "Still loading" is not
   "indefinite": the criterion is now judged by the dedicated 9s pass, and the
   1.5s count is kept as a measurement.

## Not covered by this pass (named, not implied)

- **RTL** — the app declares LTR only; no RTL pass was run.
- **Keyboard path** — covered separately by `scripts/ux-audit.mjs` (Tab-driven
  focus check, 108 controls).
- **Offline / retry, slow response, double click, back/refresh/deep-link** —
  interaction-level; not exercised here.
- **Data-driven states** (availability, variants, promo, shipping, quote,
  pending/failed/success checkout) — require the deployed build (OG-204).

## Reproduce

```bash
node scripts/store-matrix.mjs --negative-control
node scripts/store-matrix.mjs --base http://127.0.0.1:4319
```

JSON: `evidence/browser/store-matrix.json`
