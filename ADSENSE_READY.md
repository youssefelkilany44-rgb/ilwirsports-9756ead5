# ADSENSE_READY — ILWIR SPORTS Lane D checkpoint

**VERDICT: NO.** This is a bounded readiness measurement, not an AdSense approval
prediction. No submission, account action, campaign, provider change, or content
fabrication was performed.

## Guidance used

Google's current first-party guidance asks for unique, original, relevant content,
clear navigation, a good user experience, policy compliance, and a live site. It
does not publish a required post count or promise approval:

- [Make sure your site's pages are ready for AdSense](https://support.google.com/adsense/answer/7299563?hl=en)
- [Eligibility requirements for AdSense](https://support.google.com/adsense/answer/9724?hl=en)
- [What to do when your site is not ready to show ads](https://support.google.com/adsense/answer/12176698?hl=en)
- [Build and submit a sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)
- [Spam policies for Google Web Search](https://developers.google.com/search/docs/essentials/spam-policies)
- [Block Search indexing with `noindex`](https://developers.google.com/search/docs/crawling-indexing/block-indexing)

The audit's `<800` thin and `<1500` sparse character bands are local diagnostic
bands only, not Google's thresholds. No numeric article target is presented as a
Google requirement. A `noindex` header on an XML sitemap child is retained as a
diagnostic; a `noindex` rule on a submitted HTML page is a blocking finding.

## Live evidence — 2026-09-08

Command, run read-only against the public site:

```text
node scripts/adsense-content-audit.mjs --per-section 6 --json
```

Direct `/version.json` observed:

```json
{ "build": "bd2b35f2d7b7bb7f8b23057b9cbdee9055d5f76e", "branch": "__orphan__" }
```

This is the deployed build. It is not the assigned branch at `6281e232e` and
does not contain this checkpoint's audit or blog-index edits.

| Sitemap child    | Declared | Sampled |   Thin | Sparse | Non-200 |
| ---------------- | -------: | ------: | -----: | -----: | ------: |
| sitemap-pages    |       28 |       6 |      2 |      0 |       0 |
| sitemap-clubs    |      105 |       6 |      0 |      6 |       0 |
| sitemap-sessions |        3 |       3 |      0 |      3 |       0 |
| sitemap-blog     |       17 |       6 |      0 |      0 |       0 |
| sitemap-articles |    **0** |       0 |      0 |      0 |       0 |
| sitemap-sports   |      113 |       6 |      0 |      0 |       0 |
| sitemap-products |        4 |       4 |      4 |      0 |       0 |
| sitemap-venues   |       80 |       6 |      6 |      0 |       0 |
| **Total**        |  **350** |  **37** | **12** |  **9** |   **0** |

The sampled pages were all HTTP 200. The estimate is `~93` thin URLs across the
declared sitemap, based on successful samples only. Duplicate title and meta
description groups were `0`. The updated audit exits `1` because the sitemap
index advertises `sitemap-articles` while it submits zero URLs.

## Static branch evidence

- `src/routes/blog.index.tsx` contains the server-rendered list of 17 static blog
  entries and its Blog/ItemList/BreadcrumbList metadata.
- The blog index wording no longer asserts unsupported market growth or first-hand
  host experience.
- `scripts/adsense-content-audit.mjs` now exposes empty/noindex/HTTP failure flags,
  treats XML-child `noindex` as diagnostic-only, blocks submitted HTML `noindex`,
  does not count failed responses as content, and refuses an incomplete estimate.
- `src/test/wave1-adsense-readiness.test.ts` covers empty child counting, failed
  response handling, unavailable index handling, and unsupported blog-index claims.

Static source evidence is not deployed evidence. The branch has not been published.

## Blocking issues

1. **Deployment gap:** live `/version.json` is still the old orphan build, so branch
   fixes are not proven on the public site.
2. **Empty advertised child:** root-owned sitemap code currently lists
   `sitemap-articles.xml` even when its published-row result is empty. Exact root
   request: make the child conditional on at least one published article, or remove
   it from `src/routes/sitemap[.]xml.ts` until then; update the sitemap registration
   test. Do not fabricate articles.
3. **Live sampled thin surface:** 2 page URLs, 4 product URLs, and 6 venue URLs
   were below the local diagnostic band on the old build. Re-run after deployment;
   this report does not assign an unverified cause to those rows.
4. **Owner action:** no AdSense review submission is authorized or complete here.

## Exit condition

Keep this verdict **NO**. Re-measure only after publication, confirm `/version.json`
identifies the intended deployed build, confirm the sitemap index and every included
child have accurate URL counts, then review any remaining thin pages from current
runtime evidence. A green local test or a successful HTTP status alone is not an
AdSense approval signal.

## Re-measurement — 2026-09-08 (Worker E, wave-2 release branch)

Read-only: `node scripts/adsense-content-audit.mjs --per-section 6 --json` against
the live site. Result identical in shape to the table above: 350 declared, 37
sampled (all HTTP 200), 12 thin, 9 sparse, `~93` estimated thin, duplicate title /
description groups `0`, `sitemap-articles` still advertised with zero URLs,
exit `1`. Branch fixes remain undeployed; verdict unchanged: **NO**.

Branch change since last measurement (unpublished): `src/routes/sitemap[.]xml.ts`
now advertises `/sitemap-articles.xml` only when the published-articles count is
`>= 1` (fail-closed on DB error, no fabricated content). After publication the
live index should stop advertising the empty child and this blocking finding
should clear on the index axis; re-run this audit to confirm. Locked by
`src/test/adsense-lane-d-gates.test.ts` ("sitemap-articles.xml is advertised
only when a published article exists").

## Re-measurement — 2026-09-08 (Worker E, `feat/w3-release`, canonical tip `923a44489`)

Read-only, no submission, no content created. Verdict unchanged: **NO**.

```text
node scripts/adsense-content-audit.mjs --per-section 6 --json   # exit 1
node scripts/adsense-probe.mjs --json                           # pass 4/4
node scripts/check-tanstack-alignment.mjs                       # aligned 1.163.3 / 1.163.3
```

Live `/version.json`: `{"build":"bd2b35f2d7b7bb7f8b23057b9cbdee9055d5f76e","branch":"__orphan__"}` —
still the orphan deploy; every branch fix below is unproven on the public site.

Content audit (live, 350 declared / 37 sampled, all HTTP 200, dup title/desc `0`):

| Sitemap child    | Declared | Sampled | Thin | Sparse | Non-200 |
| ---------------- | -------: | ------: | ---: | -----: | ------: |
| sitemap-pages    |       28 |       6 |    2 |      0 |       0 |
| sitemap-clubs    |      105 |       6 |    0 |      6 |       0 |
| sitemap-sessions |        3 |       3 |      0 |      3 |       0 |
| sitemap-blog     |       17 |       6 |    0 |      0 |       0 |
| sitemap-articles |    **0** |       0 |    0 |      0 |       0 |
| sitemap-sports   |      113 |       6 |    0 |      0 |       0 |
| sitemap-products |        4 |       4 |    4 |      0 |       0 |
| sitemap-venues   |       80 |       6 |    6 |      0 |       0 |

Estimated thin `~93`. Thin rows measured: `/` (395 chars), `/elite` (633),
4/4 products, 6/6 venues (~473–504). Blocking finding: `empty sitemap:
sitemap-articles` (live child confirmed `<urlset/>` empty, still advertised).

Serving layer (live): ads.txt 200 with `pub-8601180242474373` DIRECT; loader
+ `google-adsense-account` meta present on `/play`; slot `1739862152` valid;
no CSP header or source meta blocking ads; trust pages 200 (`/about`,
`/contact`, `/privacy`, `/terms`); home links `/blog /about /contact /privacy`
with self canonical `/`; 1 `<nav>`, bottom-nav chrome present.

Genuine-fix vs noindex per thin section (recommendation only, nothing applied):

- `/` + `/elite`: genuine-fix (branch HomeIntro/venue-body work undeployed;
  re-measure after publish). Never noindex the flagship URL.
- Products 4/4: catalogue dark until owner migration apply + publish;
  genuine-fix only. Noindex would hide the commercial core.
- Venues 6/6: template renders name + location only; branch venue-body fix
  undeployed. Genuine-fix; noindex not recommended (local-SEO core).
- Clubs sparse 6/6, sessions sparse 3/3: UGC/fixture surface, above thin band;
  no action; sessions need real fixtures (owner-gated), not noindex.
- `sitemap-articles`: branch gate clears the index axis after deploy. No filler.

Branch change this wave (unpublished, static evidence only): revived
`src/test/blog-seo.test.ts` (14 skipped → 10 green, mechanical index↔sitemap
parity over all 16 posts) and `src/test/markets-seo.test.ts` (repointed
sitemap assertion to `src/lib/sitemap-shared.ts`, 9/9 green). Static
sitemap/blog integrity: 16/16 POSTS slugs == 16/16 sitemap entries == 16/16
route files; live `sitemap-blog.xml` carries 17 locs (index + 16).

Open (propose-only, shared file untouched): `src/routes/__root.tsx` default
head still has no canonical/hreflang fallback (confirmed in source; per-route
heads like `/blog` and `/` set their own). Exact patch proposed in
`reports/w3-release.md`; needs root edit + publish, then live re-measure.
