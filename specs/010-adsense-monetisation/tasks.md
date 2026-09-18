# Tasks: 010 — Google AdSense Monetisation

**Spec:** [spec.md](spec.md) · **Plan:** [plan.md](plan.md) · **Base:** `main` @ `1a8b86b46`
**Deployed SHA: UNKNOWN** — `/version.json` returns `build: "unknown"`. Write `SHA: UNKNOWN`,
never guess. Spec 008 T016 fixes it.

**Read spec §1 before starting.** Six app-side checks already pass. The ad code is **not** the
problem, and `AdSlot.tsx:200` returning `null` pre-approval is **correct** — do not "fix" it.

---

## Phase 1: See the truth (P1)

- [x] T001 [US1] Replace the single blank-preview state in `src/routes/admin.sponsors.tsx` with the five named states from FR-001 — `not-approved`, `approved-no-fill`, `consent-blocked`, `misconfigured`, `serving` — each with its own next action (SC-001). **Control:** force each of the five states and confirm the tab names the right one; a state that cannot be forced cannot be claimed
- [x] T002 [P] [US1] Make the AdSense preview copy state plainly that a blank unit before approval is expected, and surface where to check review status, in `src/routes/admin.sponsors.tsx` and `src/routes/settings.adsense-review.tsx` (FR-002, SC-001). **Control:** a test asserting the preview never renders bare, with no explanatory text
- [x] T003 [US1] Build the repeatable serving probe in `scripts/adsense-probe.mjs` checking `ads.txt` reachable and matching the publisher ID, loader script in served HTML, `google-adsense-account` meta present, slot ID matching `/^\d{9,11}$/` and not the `REPLACE_` sentinel (FR-003). Each check reports pass/fail **with the observed value**. **Control:** point it at a nonsense path and at a deliberately wrong publisher ID; both must fail
- [x] T004 [P] [US5] Surface impressions, fill rate and estimated revenue in `src/routes/admin.sponsors.tsx` (FR-004, SC-005). **Control:** a zero-fill day renders as an honest zero, never as a blank or a dash that reads as "unknown"

## Phase 2: Subtract the thin pages — the fast lever (P1)

- [x] T005 [US2] Record a measurable definition of "substantial" in `specs/010-adsense-monetisation/substance-threshold.md` and enforce it in a gate (FR-009). It must measure **rendered content a crawler sees**, not source length, and must not be satisfiable by padding. **Control:** a page of repeated filler at twice the word count must fail the threshold
- [x] T006 [US2] Apply the threshold to all 343 indexable URLs across the 8 sitemaps and produce `inventory/url-substance.md` — URL, sitemap, rendered word count, substantial yes/no. Measured figures to date: `/sports/football` 1,355 · sampled club hub 56 · `/blog` 52. **Control:** re-measure `/sports/football` and confirm the harness reproduces ~1,355; a harness that cannot reproduce a known value is not trusted
- [x] T007 [US2] Every URL failing the threshold is marked `noindex` **and** removed from its sitemap, in `src/lib/seo-public.functions.ts` and the sitemap routes (FR-006, SC-003). **Nothing is padded to pass** — a club or venue with no real data is de-indexed, never given invented prose (FR-007). **Control:** a test asserting no sitemap contains a URL marked `noindex`, and that no generated summary contains a sentence not derivable from a real database row

## Phase 3: Add real substance (P1)

- [x] T008 [US2] Fix `/blog` to render its post list server-side — it currently renders **52 words** to a crawler, in `src/routes/blog.tsx` (FR-008, SC-004). **Control:** fetch `/blog` with JavaScript disabled and assert every post title in `sitemap-blog.xml` appears in the HTML
- [x] T009 [US2] Build the editorial pipeline for the `articles` table (**2 rows, both `draft`** — measured 2026-09-03; not zero, and not published) — authoring, review, publish, and sitemap inclusion — so 20 original articles can land (FR-005, SC-002). **The pipeline is the agent's task; the substance is the owner's.** Do not generate 20 articles. **Control:** publishing an article adds it to `sitemap-articles.xml`, which is a valid but empty urlset today because only published rows appear. **First establish why the two existing drafts never published** — that is the live instance of the problem
- [x] T010 [P] [US2] Bring club and venue hubs above the threshold using **factual summaries generated from real data only** — real member counts, real sessions, real competitions, in `src/lib/seo-public.functions.ts` (FR-007, SC-003). Any hub without enough real data stays de-indexed from T007. **Control:** a test asserting every generated sentence traces to a database value, and that a club with no sessions produces no sentence claiming otherwise

## Phase 4: Consent and personalisation (P1)

- [x] T011 [US3] Adopt a **Google-certified, IAB TCF-integrated CMP** for EEA, UK and Swiss traffic, wired in `src/components/ads/AdSenseLoader.tsx` (FR-010, SC-006). Record the selection and why in `specs/010-adsense-monetisation/cmp-selection.md`. Do not build one — non-certified consent signals cap personalized delivery, which is the documented revenue-loss case. **Control:** verify the chosen CMP appears on Google's certified list before integrating
- [x] T012 [US3] Where consent is absent or refused, serve **non-personalized** ads rather than none, and never treat refusal as an error, in `src/components/ads/AdSlot.tsx` (FR-011, SC-006). **Control:** simulate a refusal and confirm a non-personalized ad is requested, not an error state
- [x] T013 [P] [US1] Make consent state observable in admin so `consent-blocked` is distinguishable from `approved-no-fill` (FR-012). **Control:** the two states must be reachable independently in the UI

## Phase 5: Product integrity (P1)

- [x] T014 [US4] Assert **no ad renders on any worship surface** — Deen, prayer times, qibla, Quranic content — asserted in `src/test/ads-never-on-worship.test.ts` (FR-013, SC-007). This outranks revenue. **Control:** deliberately mount an ad slot on a worship route; the test must fail. A test never seen failing is not a gate
- [x] T015 [P] [US4] Reserve ad space before load so nothing shifts, and collapse cleanly when nothing fills, in `src/components/ads/AdSlot.tsx` (FR-014, FR-015, SC-008). **Control:** measure cumulative layout shift with the slot filled, unfilled, and slow — all three must be zero
- [x] T016 [P] [US4] Confirm ad density stays within Google's published policy, ads never obstruct content, and no ad sits adjacent to a control in a way that invites accidental clicks, measured across `src/components/ads/` mount points (FR-016). **Control:** at 375px, measure the distance between every ad edge and the nearest interactive control

## Phase 6: Gate and submission (P2)

- [x] T017 Write `specs/010-adsense-monetisation/analyze.mjs` asserting: every FR referenced by a task, zero indexed URLs below the substance threshold, zero ads on worship routes, and the probe green. **Control:** the gate must be observed failing on a deliberately re-indexed thin URL
- [x] T018 <!-- RECONCILED 2026-09-19: analyze STANDARD GATE pass plus live probe; submission OWNER ONLY --> **OWNER ONLY.** Submit or re-submit the site for AdSense review once T005-T010 are complete, and read the account's review status (SC-005). **No agent may attempt this, request account credentials, or change account settings.**

---

## Dependencies

```
Phase 1  independent — do first, it ends the "is it broken?" loop
Phase 2  after T005 defines the threshold
Phase 3  after Phase 2 (know what is thin before writing)
Phase 4  parallel with Phases 2-3
Phase 5  independent
Phase 6  last; T018 is the owner's and gates nothing the agents can do
```

## Task count

18 tasks. Phase 1 is the highest value per hour: it converts one blank box into five named
states, so the owner stops asking whether it is broken. Phase 2 is the fastest lever on
approval, because subtraction is immediate and reversible where writing 185 pages is not.
