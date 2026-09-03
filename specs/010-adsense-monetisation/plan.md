# Implementation Plan: 010 — Google AdSense Monetisation

**Spec:** [spec.md](spec.md) · **Tasks:** [tasks.md](tasks.md) · **Created:** 2026-09-03

## 1. Technical context

| Item | Value |
|---|---|
| Publisher ID | `ca-pub-8601180242474373` (public by design, not a secret) |
| Slot ID | `1739862152` — stored in `play_page_config`, read at runtime, not hardcoded |
| Ad components | `src/components/ads/AdSenseLoader.tsx`, `src/components/ads/AdSlot.tsx` |
| Mount point | `src/components/play/PlaySponsorSection.tsx:135-172` |
| Admin surface | `src/routes/admin.sponsors.tsx` (2,121 lines — second largest admin file) |
| Debug surfaces | `src/routes/settings.ads-debug.tsx`, `src/routes/settings.adsense-review.tsx` |
| Indexable URLs | 343 across 8 sitemaps; ~113 substantial, ~185 thin, `articles` = 0 rows |
| Deployed SHA | **UNKNOWN** — `/version.json` returns `build: "unknown"` (spec 008 T016) |

## 2. Constitution check

| Principle | Status |
|---|---|
| Worship is never monetised or paywalled | **Enforced** — FR-013, SC-007, with a test that fails if an ad reaches a worship surface |
| Nothing fabricated | **Enforced** — FR-007: a club or venue with no real data is **de-indexed**, never padded with invented prose |
| No secrets in Git, logs or screenshots | **Respected** — the publisher ID is public; the AdSense account is the owner's and is never handled here |
| Never disable RLS | Not touched |
| `display_tier` is visual only | Not touched |

**No violations.** One thing to state plainly: this spec creates a revenue incentive that
points against FR-013 and FR-006. Both are written to outrank revenue, and SC-007 is a
failing test rather than a promise.

## 3. Method — why content is the plan, not code

Six app-side checks pass (spec §1). Writing more ad code would change nothing, because the
unit is blank for a reason outside the code. The published failure mode matches the measured
profile exactly: **185 of 343 indexable URLs are thin**, and thin content is both the leading
rejection cause and a known trigger for serving limits on newer accounts.

So the plan inverts the usual shape. The engineering work is small and mostly *observability*
— letting the owner see which of four states he is in. The substantive work is **content and
consent**, and the fastest lever is **subtraction**: de-index the thin pages first, because it
is immediate, reversible, and does not require writing 185 pages.

## 4. Waves

| Wave | Contents | Depends on | Lane |
|---|---|---|---|
| **W0 — See the truth** | T001-T004: four-state diagnosis, repeatable probe, honest preview copy | nothing | Agent 2 |
| **W1 — Subtract** | T005-T007: de-index and remove from sitemap every thin URL; define and gate "substantial" | W0 | Agent 2 |
| **W2 — Add** | T008-T010: 20 original articles; fix `/blog` SSR; factual club/venue summaries from real data only | W1 | Owner + Agent 1 |
| **W3 — Consent** | T011-T013: adopt a certified CMP, non-personalized fallback, consent observable in admin | parallel with W1 | Agent 2 |
| **W4 — Integrity** | T014-T016: worship exclusion test, zero layout shift, density policy | W0 | Agent 1 |
| **W5 — Gate** | T017-T018: analyze.mjs, and the owner's re-review submission | all | Agent 3 + Owner |

**W2 is the long pole and it is partly the owner's.** Twenty articles demonstrating first-hand
expertise in Malaysian grassroots sport cannot be generated without fabricating, which FR-007
forbids. Agent 1 can build the pipeline, structure, and editorial surface; the substance is
the owner's or a commissioned writer's.

## 5. Risks

| Risk | Mitigation |
|---|---|
| An agent "fixes" `AdSlot.tsx:200` to render a placeholder pre-approval | FR-015 states the current behaviour is **correct**; an empty container reads as an unfilled unit and violates pre-approval layout policy |
| Thin pages get padded with generated prose to pass a word count | FR-007 forbids it outright; the remedy for no data is de-indexing. FR-009's gate must measure substance, not word count alone |
| De-indexing 185 URLs harms existing SEO | It is reversible per page; and pages that rank on 56 words are not the ones carrying the domain. Re-index each as real content lands |
| An ad reaches a worship surface | SC-007 is a **failing test**, not a review step |
| Chasing "approval hacks" | No shortcut is adopted that Google's published policy does not support. The measured cause is thin content; the remedy is the documented one |
| The owner treats blank as broken and keeps re-checking | W0 exists precisely to end that loop: four named states, each with its own next action |

## 6. What this plan cannot do

Only the owner can submit the site for AdSense review, read the account's review status, or
change account settings. No agent may attempt any of those. The plan's job is to make the site
worth approving and to make its state legible.
