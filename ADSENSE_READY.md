# ADSENSE_READY — ILWIR SPORTS approval readiness (Lane D, 2026-09-07)

Branch: `muse/overnight-0907-lane-d` · Base SHA: `ff70645d5` · Production SHA at measure time: old (`bd2b35f2d`-era, predeploys all fixes below).
Probe: `node scripts/adsense-content-audit.mjs --per-section 6` (extended this lane: empty-section + X-Robots-Tag flags).

**VERDICT: NO — not yet submittable.** Code-side approval defects found this lane are fixed and gated;
what remains is deployment + owner data, listed under Blocking issues. Do NOT resubmit (owner-only action).

---

## 1. Technical serving — GREEN (unchanged, re-verified by read)

| Check | Result |
|---|---|
| `ads.txt` | `public/ads.txt` → `google.com, pub-8601180242474373, DIRECT, f08c47fec0942fa0` |
| Loader + `google-adsense-account` meta + slot `1739862152` | present (`src/routes/__root.tsx`, `PlaySponsorSection`, `AdSlot`) |
| Pre-approval blank-unit behaviour (`AdSlot` returns null) | correct, untouched |
| Worship surfaces | ad-free by `isWorshipSurface` gate (spec-010 analyze gate covers it) |

## 2. Content quality — fixed this lane

**De-fabricated venue "rankings" (the highest-risk finding).** Five indexed posts ranked named
third-party businesses with specific prices/schedules that were never verified
(Powerleague, KGPA, Padal Nation/RAKET/Reserve Padel, "KL Lionesses Tue @ Powerleague",
"Padel Society ladies clinics", "Pacers KL Wed @ Bukit Aman", "more than 40 courts",
"2–3 clubs in Penang/JB"). Misleading business claims are a policy violation, not just
thin content. Rewritten as honest criteria guides (same slugs, CTAs and depth preserved):

- `blog.best-futsal-courts-kuala-lumpur` → "KL Futsal Courts: How to Pick a Good One"
- `blog.badminton-petaling-jaya-courts` → "Badminton Courts in PJ: How to Pick a Good Hall"
- `blog.padel-subang-where-to-play` → criteria guide (same title stem)
- `blog.padel-malaysia-2026-guide` → removed named-club roster + invented counts
- `blog.women-sports-malaysia` → how-to-find guide (no invented clubs/schedules)

**Retitled three mismatch titles** whose bodies contain no ranking
(`kl-padel-court-guide` "Rankings"→"Guide", `pj-badminton-hall-reviews` "Ranked by"→"Guide",
`subang-futsal-playbook` "Top 5 Arenas"→"Playbook"); `/blog` index excerpts + `BlogPosting`
JSON-LD synced (titles live in `blog.index.tsx` POSTS, which also feeds the JSON-LD).

**Removed unprovable marketing claims** from indexable heads: "#1" on `/`, `/play` (×3),
`/sports-app-malaysia`; invented "1000+ Muslim athletes" on `/play`.

**Softened invented stats** to hedged prose: "5x", "cuts no-shows in half", "thousands of
hosted sessions", "5-to-500", "Real tactics from founders", "Malaysia's busiest padel scene".

**Price-range policy:** typical RM ranges stay ONLY where hedged with "typical"/"confirm when
you book" (kl-padel, subang-playbook, sunway-pickleball, pj-airflow posts). No venue-specific
prices anywhere.

## 3. Navigation — fixed this lane

- Trust pages (About/Contact/Privacy/Terms) were linked only from `/login` and `/play`.
  Added a trust row to `HomeIntro` (`About · Contact · Privacy · Terms`), one tap from `/`.
- Static internal-link audit over all touched posts + HomeIntro + BlogPost: **LINK-AUDIT-OK**
  (script: `linkaudit.cjs` in temp; every internal `to=`/`href=` resolves to a route file,
  dynamic hub, or locale path).
- No "coming soon" as a page: `CommunityComingSoonCard` renders only inside `/compete` below
  real guide content, and `/compete` is NOT submitted in any sitemap.

## 4. Legal / trust — GREEN

`/about`, `/contact`, `/privacy`, `/terms` exist with unique titles, descriptions, canonicals
(verified by head scan 2026-09-07). Consent-gate links to `/terms` + `/privacy` from
`LegalConsentGate`; `/login` + `/play` footers link both.

## 5. Indexing

- **Sitemap ↔ noindex consistency:** venues share `isSubstantialVenue` (page + sitemap, one
  function). Clubs: locale variant + sitemap filter are contradiction-free (sitemap filter is
  deliberately narrower ⇒ inclusion implies indexability). **Fixed:** canonical `/club/$clubId`
  never noindexed thin clubs — now uses `isSubstantialClub`, same rule as the locale twin.
- **Canonical:** added self-canonicals to `/compete`, `/tournaments` (tournament PDP, club,
  venue, product, city, session heads already canonicalise). 404 component sets
  `noindex, follow` + honest title.
- **hreflang/locale:** city heads emit en-MY/ms-MY (+x-default), UK city slugs en-GB/en;
  `og:locale` en_MY + ms_MY alternate. `$locale.*` variants noindex when content-less.
- **robots:** private surfaces (`/admin`, `/api`, `/auth`, `/checkout`, `/cart`, `/settings`,
  `/gallery`, …) disallowed for `*` + all named AI-answer-engine crawlers (AEO/GEO welcomed on
  public content only). `/host` redirect stub noindexed. `/markets` filtered variants noindexed
  with hub canonical.
- **ads.txt:** single DIRECT line, correct publisher ID.
- **Structured data:** Blog index emits `Blog` + `ItemList` + `BreadcrumbList`; article reader
  emits Article graph w/ breadcrumbs + FAQ only when authored; PDP emits Product (+AggregateRating
  /Review ONLY with real reviews, FAQPage ONLY with authored FAQ); city/club/tournament/venue
  pages emit WebPage/SportsClub/SportsEvent/LocalBusiness + breadcrumbs. No schema advertises
  content not on the page.
- **Titles/descriptions:** unique per page after this lane's retitles (live audit: 0 duplicate
  `<title>`, 0 duplicate meta descriptions in sample).
- **Currency:** MYR-first everywhere public; `sessions.new` host form offers MYR/SGD/USD/GBP/AUD
  (functional selector for real host input, not content). Live audit: no locale×currency flags.
- **Mobile:** 375px is a standing repo gate (prior lanes verified store/cart at 375px, zero
  horizontal overflow); this lane's changes are text/meta-only, no layout touched.

## 6. Articles / SEO brain — operating contract (no filler pipeline)

The CMS pipeline exists (`admin.articles*`, review→publish, published-only
`sitemap-articles.xml`, related + discovery rails, per-article schema). The rule going forward:

1. real user/search need → 2. research → 3. brief → 4. genuinely useful ORIGINAL page →
5. internal links (index + rails + hub backlinks) → 6. schema matching visible content →
7. index/noindex decision (`isSubstantial*` or editorial bar: ≥150 words body, TTR ≥0.35) →
8. sitemap inclusion ONLY if indexed → 9. measurement (`adsense-content-audit.mjs`) →
10. update or de-index. **Never manufacture filler to raise word counts.** A page that should
not be indexed is noindexed AND removed from its sitemap. Venue/club prose is generated ONLY
from real DB rows (`venueSummarySentences`, `clubSummaryParagraph` — every sentence traces to
a column; missing value drops the sentence).

## 7. Remaining thin pages (live audit, old SHA — deploy-gated, NOT code gaps)

`node scripts/adsense-content-audit.mjs --per-section 6` (2026-09-07, production = old SHA):

```
section        declared  sampled   median     min     max   thin  sparse  non-200
sitemap-pages      28        6     2537     395    2669      2       0        0
sitemap-clubs     105        6      977     941     984      0       6        0
sitemap-sessions     3        3     1062    1058    1062      0       3        0
sitemap-blog       17        6     2707    2360    3689      0       0        0
sitemap-articles     0        0        0       0       0      0       0        0
sitemap-sports    113        6     9787    9445    9792      0       0        0
sitemap-products     4        4      375     370   404      4       0        0
sitemap-venues     80        6      489     473   504      6       0        0
URLs submitted: 350 · thin in sample 12/37 · estimated thin ~93.
New: "Empty child sitemaps: sitemap-articles HTTP 200" flag works.
```

Thin URLs by name (chars): `/` 395, `/elite` 633 (both = missing HomeIntro-era body on old SHA —
fixed, undeployed); 4× `/product/*` ~375 (dark catalogue — owner migrations pending, NOT an
AdSense code issue); 6× `/venues/*` ~480 (old-SHA page rendered chrome only; venue-body fix +
sitemap/page gate agreement ship with deploy). Zero duplicate titles/descriptions.

**Thin-page count, before → after (code-side, statically provable):**
- Indexable-with-thin-content code defects: club-canonical-noindex gap (any thin public club
  indexable at `/club/*`) — FIXED; "#1"/"1000+" claims on 3 surfaces — FIXED; 5 fabricated
  venue guides + 3 mismatch titles — FIXED; trust pages unreachable from `/` — FIXED.
- Live-measured thin estimate stays ~93 until deploy; every remaining thin URL traces to (a)
  undeployed fixes, (b) unapplied catalogue migrations, or (c) genuinely session-less venues
  the new gate de-indexes automatically once live. Re-run the audit post-deploy (Astra action).

## 8. Blocking issues (why READY is NO)

1. **Deploy lag.** None of this lane's (or the venue/homepage/markets) fixes are live;
   production still serves the old SHA. Re-measure after publish.
2. **Dark catalogue.** 4 product URLs render ~375 chars until the owner applies the catalogue
   migrations (`APPLY-ORDER-VERIFIED.md`) and publishes.
3. **Empty `sitemap-articles`.** Valid but zero-URL (2 draft rows, 0 published — owner
   substance, per spec-010 T009 the pipeline is the agent's task, the articles are the owner's).
   Submitting an empty urlset is not a violation, but 20 substantial original articles remain
   the published approval bar (SC-002).
4. **Orphan `sitemap-uk.xml`.** Parked UK-expansion stub (empty urlset, noindex header,
   unlisted in index). Harmless but `scripts/check-uk-sitemap.mjs` expects the finished 180-URL
   version and fails — parked, documented in the lane-D gates test allowlist.
5. **Owner-only:** any AdSense resubmit click; CMP selection is recorded
   (`cmp-selection.md`) but live consent-state verification needs production.

## Evidence

- `node scripts/adsense-content-audit.mjs --per-section 6` → table above (full output +
  `--json` saved in run temp; thin-URL list extracted: `/`, `/elite`, 4 products, 6 venues).
- `bunx vitest run src/test/adsense-lane-d-gates.test.ts` → **49 passed**.
- `bunx vitest run adsense-content-readiness + seo-substance-and-sitemap-deindex + blog-seo + seo-jsonld-article` → **24 passed, 14 skipped** (pre-existing skips).
- `bunx tsc --noEmit` → 1 error in `src/lib/app-icon.functions.ts` (missing
  `@/generated/repo-info`): pre-existing worktree codegen artifact (`gen:repo-info` runs on
  `pretypecheck`/`prebuild`), file untouched by this lane. Zero errors in touched areas.
- Commits: `4afa3ff94` (claims/de-fabrication/noindex/canonical), + gates/audit/HomeIntro commit.
