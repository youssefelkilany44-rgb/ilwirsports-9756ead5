# Why the 2 draft articles never published (owner question, 2026-09-03)

Measured against production `d2b1d7a46` with the admin QA token
(`scripts/article-body-column.mjs`, `score-obsidian-draft.mjs`,
`compute-obsidian-score.cjs`; raw rows in `articles-drafts-raw.json`).

## Draft 1 — "Draft Sport City Hub" (`draft-sport-city-hub-48fc0d38`)

A scaffold, not an article: `body_md` length **0**, no sport/city/club
edges, no cover, untouched since **2026-06-09**. Readiness score ≈ 0 →
`block`. It was never going to publish; it is left-over template state and
a candidate for archive (owner decision — proof lane does not delete).

## Draft 2 — "ILWIR Obsidian Energy: Elevate Your Game…" (`ilwir-obsidian-energy-unyielding-performance-modesty`)

The real one: sport_slug=`store`, `body_md` 9,158 chars (1,359 normalized
words), SEO title + meta description + excerpt + 5 FAQ entries present,
updated 2026-08-27.

**Readiness score: 44/100 → `block` (< 60).** Store-kind check-by-check
(geography checks correctly excluded for `store` kind since the T027-era
fix — a product article is not a city hub):

| Check | Weight | Result | Why |
|---|---|---|---|
| product_linked | 12 | **FAIL** | zero `/product/` links in body — the Article→Product graph edge was never made |
| product_cta | 6 | **FAIL** | `pdpLinksInBody` = 0 — no "Shop it" markdown CTA |
| author_profile | 8 | **FAIL** | author_name set to "ILWIR Editorial" but no /authors/ profile edge |
| internal_links | 6 | **FAIL** | 1 internal link in body (needs ≥ 2) |
| hero | 6 | **FAIL** | `hero_url` null — "AI hero" never generated (`hero_job_status: idle`) |
| body_length | 8 | pass | 1,359 words |
| faq | 6 | pass | 5 entries |
| duplicate_exact / near | 12 | pass | no duplicate draft |
| author_set | 4 | pass | "ILWIR Editorial" |

## The answer

**The publish gate is working as designed and the article is genuinely
incomplete.** It has never been blocked unfairly: every failing check is a
concrete, fixable item (add a product CTA link, generate the hero, add one
internal link, create the author profile page). The T027 control — "a
complete article can actually reach 80" — holds for this kind: 68 points
are available to a store article and 44 are already earned; the missing 24+
are exactly the five items above.

Owner path to publish (in the editor, no code change):
1. Add `[Shop the Obsidian Energy](/product/ilwir-obsidian-energy-…)` to the
   body — flips product_linked (+12) AND product_cta (+6) at once.
2. Click "AI hero" (hero +6).
3. Add one more internal link (internal_links +6).
4. Create/attach the "ILWIR Editorial" author profile (author_profile +8).
Items 1–4 alone move 44 → 76 (warn); item 4's profile page plus any one more
pass crosses 80 (publish allowed).

Second draft ("Draft Sport City Hub") is scaffold residue — archive or
delete at owner discretion.
