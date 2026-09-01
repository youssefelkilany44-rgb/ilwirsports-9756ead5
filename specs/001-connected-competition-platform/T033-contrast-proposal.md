# T033 — WCAG AA Contrast Proposal (BRAND DECISION REQUIRED — nothing applied)

Status: PROPOSAL ONLY. Per directive ILWIR-A1-20260901 item 4: "Raising those
values is a brand decision — propose the values, do not silently restyle."
No stylesheet was touched. The owner approves, then an implementer applies.

## Where the observed numbers come from

Observed failures: 15 text nodes below 4.5:1; worst 2.13:1 (pillar strip),
3.47:1 (division labels), all at 9–11px uppercase.

The theme tokens themselves are fine — computed against `src/styles.css:114-127`
(conversions from the oklch comments):

| Token | Hex | on onyx #0A0A0A | on obsidian #141414 | on graphite #1F1F1F |
|---|---|---|---|---|
| mist #A3A3A3 | full opacity | 7.85:1 | 7.30:1 | 6.53:1 |
| gold #D4A857 | full opacity | 8.99:1 | 8.37:1 | — |
| emerald-glow #36D399 | full opacity | 10.31:1 | 9.59:1 | — |
| pearl #F5F5F2 | full opacity | 18.13:1 | 16.87:1 | — |

A 2.13:1 floor is only reachable by alpha-faded text. The failing nodes are
text using opacity modifiers — `text-mist/60`, `text-mist/70`,
`text-gold/60`-style patterns (present throughout: e.g. `_tabs.clubs.tsx`
`text-mist/60`, `text-mist/70` meta lines). Computed effective contrast:

| Pattern | Effective color | on onyx | on obsidian |
|---|---|---|---|
| mist @ 60% | #666666 | 3.45:1 | 3.41:1 |
| mist @ 50% | #565656 | 2.70:1 | — |
| mist @ ~40% | ≈#4E4E4E | ≈2.2:1 | — |

2.13:1 corresponds to mist/40-ish over onyx — consistent with the pill strip's
faded labels. 3.47:1 is mist/60 over obsidian (division labels sit on cards).

## The proposed fix (one rule + floor values, not 15 bespoke restyles)

**Rule A — alpha floor:** no text below 12px may use an opacity modifier
below 75% on any of its carriers. Enforced per pattern:

| Failing pattern | Proposed replacement | Resulting contrast (onyx / obsidian) |
|---|---|---|
| `text-mist/40` (pillar strip, worst 2.13:1) | `text-mist/75` | 4.81 / 4.60 — PASS |
| `text-mist/60` (division labels, cards; 3.47:1) | `text-mist/75` | 4.81 / 4.60 — PASS |
| `text-mist/70` (meta lines ≥ 4.3:1, borderline) | `text-mist/75` | 4.81 / 4.60 — PASS |
| `text-gold/60` (gold labels below AA) | `text-gold/70` (4.68:1) or full `text-gold` | 4.68 — PASS |
| 9px/10px uppercase body copy | keep token, add `text-[11px]` floor for body meta (size is a separate brand call — see Open question 2) | n/a |

Computed floor rationale: mist @ 75% is the highest fidelity that still clears
AA on the lightest carrier it sits on (obsidian 4.60:1); @ 72% it misses
(4.48:1). Gold @ 70% is the equivalent floor for gold (4.68:1 obsidian).

**Full-opacity alternates if the owner prefers token purity over alpha floors:**

| Slot | Proposed value | on onyx | on obsidian |
|---|---|---|---|
| Meta text token (replaces mist/≤70 uses) | mist #A3A3A3 as-is | 7.85 | 7.30 |
| Gold labels (replaces gold/60 uses) | gold #D4A857 as-is | 8.99 | 8.37 |

i.e. the simplest brand-safe fix may be: **drop the opacity modifiers on the 15
failing nodes entirely** — every token at full opacity already clears AA with
margin.

## Open questions for the brand owner (1 per item, answer inline)

1. Alpha floor rule (75% text) vs full-opacity tokens on the 15 nodes — which?
2. Do 9–11px uppercase labels get a size floor (≥11px) in the same pass, or is
   size explicitly out of scope for T033?
3. Do the 5 gateways' pills (gold/10 chip over onyx, emerald/12 over obsidian)
   count among the 15, or are chip-on-chip surfaces excluded?

## Why this is a proposal and not a commit

Applying any of these changes restyles user-visible surfaces across the app
(not only the 15 audited nodes — alpha classes appear app-wide). The directive
explicitly reserves that call for the brand owner. Verification protocol once
applied: re-run the contrast audit on the owner's browser session (T033's
"UNVERIFIED — no browser" note in baseline-observed.md:74 flips only there).
