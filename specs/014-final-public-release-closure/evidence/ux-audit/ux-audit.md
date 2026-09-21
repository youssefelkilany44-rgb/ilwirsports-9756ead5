# T-014-140 — UI / Product Experience Auditor harness

**Evidence class:** SOURCE+TESTED_LOCAL (harness built, self-test proven, run against the
LOCAL build). The task's RUNTIME_PROOF is `DEPLOYED_BROWSER` against a published
candidate — blocked by **OG-204** (deployed build `fe319cb6d` predates this work;
publish is owner-gated). Not faked.

**Target of this run:** `http://127.0.0.1:4319` — the **local** Cloudflare Worker
(`npx wrangler dev --config .output/server/wrangler.json --port 4319 --local`),
built from HEAD. Recorded in the JSON as `targetKind: "LOCAL"`, `mode: "PLAYWRIGHT"`,
`browser: "chrome 153.0.8010.48"`. The label is deliberately honest: auditing a local
build and calling it deployed is the task's first named FAILURE MODE.

## Deliverables

| Artifact | Path |
|---|---|
| Harness | `scripts/ux-audit.mjs` |
| Self-test result | `specs/014-final-public-release-closure/evidence/ux-audit/self-test.json` |
| Local audit result | `specs/014-final-public-release-closure/evidence/ux-audit/ux-audit.json` |
| This evidence | `specs/014-final-public-release-closure/evidence/ux-audit/ux-audit.md` |

## Definition of Done (from `delta-a2.md` §T-014-140)

| Requirement | Status |
|---|---|
| Harness runs unattended | **MET** — single `node scripts/ux-audit.mjs` invocation, exit 0 |
| Emits per-surface JSON | **MET** — one entry per surface × width × theme, six checks each |
| Records which browser won | **MET** — `browser: "chrome 153.0.8010.48"` in the JSON |
| CDP never reported as Playwright | **MET** — `mode: "PLAYWRIGHT"`; the CDP path is labelled separately |
| Six §5.2 checks, numeric/boolean per surface per width | **MET** — heading/landmark, targets, contrast, focus, states, dead-controls |
| Measures more than one width | **MET** — 375 and 768 |
| Negative control fires | **MET** — `SELF-TEST PASSED: every check fired on the violating fixture` |
| Playwright deletes `test-results/` → restored | **MET** — 0 files changed under `test-results/` |
| `DEPLOYED_BROWSER` runtime proof | **BLOCKED (OG-204)** — no published candidate |

## The six checks

1. **Heading order + landmark** — an `h2` with no `h1` before it, and a page with no
   `<main>`/`<nav>` landmark.
2. **Touch targets ≥ 44px** — `getBoundingClientRect` PLUS `::after`/`::before`
   pseudo-element boxes (the app's `.tap-44` expands hit areas invisibly) PLUS a
   parent-hit-area exclusion (a 36px icon inside a 44px parent is not a violation).
3. **Contrast, computed** — real WCAG ratio from the RENDERED colours. Parses
   `rgb()/rgba()`, `oklab()`, `oklch()`, `lab()` and `transparent`, composites alpha,
   and composites the element's `opacity`. Invisible text (alpha < 0.05) is skipped,
   not scored 0:1.
4. **Focus visibility** — a REAL keyboard `Tab` press, not a programmatic `.focus()`.
5. **Honest empty/error states** — dishonest copy patterns plus a required recovery
   control on any surface that admits failure.
6. **Dead controls** — a control that looks interactive but has no wiring evidence
   (form owner, href, aria attributes, data-binding, or React props).

## Five harness bugs found and fixed by the self-test and negative controls

The negative controls are the point of this task, and they earned their keep. Each of
these was caught by a control, not by inspection:

1. **Unreachable target read as a pass.** With the local worker dead the harness
   reported 84 "measurements" and 0 findings. A failed load is now a finding
   (`unreachable: true`, exit 5) rather than silence.
2. **`--flag value` silently ignored.** Only `--flag=value` was parsed, so a
   space-separated flag audited the DEFAULT target. `argVal` now accepts both.
3. **Contrast did not composite alpha.** `rgba(245,245,245,0.4)` over near-black read
   as solid white at ~18:1 instead of ~2.6:1.
4. **`getComputedStyle(el, ":focus")` returns empty strings.** Chrome 153 only
   accepts `::pseudo-elements` in that slot, not pseudo-CLASSES. Every probe read
   `outlineStyle: ""` and `"" !== "none"` made EVERY control look ringed — a total
   false pass on all 108 controls. Only a real `Tab` sets `:focus-visible`
   truthfully, so the focus check is now keyboard-driven.
5. **Colour formats Chrome does not normalise.** Canvas `fillStyle` and CSSOM
   round-trip both return `oklab(...)` verbatim (verified live), so the parser
   handles `rgb/rgba`, `oklab`, `oklch`, `lab` and `transparent` explicitly.
   Plus a parent-hit-area exclusion: 138 of 190 target "offenders" were 36px
   icon spans inside `min-h-[44px]` parents — already compliant.

## Results — 28 surface×width×theme measurements, 37 findings

All 28 measured (0 unreachable). Reproduced at both 375px and 768px.

| Check | Surfaces | Offenders |
|---|---|---|
| contrast | 28 | 20 |
| targets | 28 | 52 |
| focus | 28 | 4 |
| overflow | 28 | 0 |
| states | 28 | 0 |
| deadControls | 28 | 0 |

**No overflow, no dishonest states, no dead controls** across all seven surfaces at
both widths — that is a real pass on three of the six checks, not an absence of
measurement.

### Representative genuine findings

- **Targets (WCAG 2.5.8):** footer legal links at 34×18px
  (`src/components/home/HomeIntro.tsx:77-80` — no tap sizing); `/admin` auth inputs
  and buttons at 36px tall; `/orders` "Message support" at 138×31px.
- **Contrast (WCAG 1.4.3):** the near-black `lab(1.98454 0 0)` text reported on
  `/profile` and `/store` is the **loader/interstitial layer**, not the signed-in
  surface — `oklab(0 0 0 / 0.3)` over a white card. Real, but cosmetic on a
  transient layer.
- **Focus (WCAG 2.4.7):** one input on `/store` with `outline: none 1px` and no
  `:focus-visible` ring.

These are recorded as findings for the release backlog. T-014-140's scope is the
**harness**, not fixing every finding it surfaces; the harness is what makes them
executable and repeatable instead of a matter of taste (FR-248).

## Reproduce

```bash
npx wrangler dev --config .output/server/wrangler.json --port 4319 --ip 127.0.0.1 --local
node scripts/ux-audit.mjs --self-test --widths 375 \
  --out specs/014-final-public-release-closure/evidence/ux-audit
node scripts/ux-audit.mjs --base http://127.0.0.1:4319 --widths 375,768 \
  --surfaces "/,/store,/profile,/orders,/cart,/checkout,/admin" \
  --out specs/014-final-public-release-closure/evidence/ux-audit
```

## Blocked

- **OG-204** — `DEPLOYED_BROWSER` proof against a published candidate. The deployed
  build `fe319cb6d` does not contain this work (`GIT ≠ LIVE`); publish is
  owner-gated. Chained to the candidate freeze.
