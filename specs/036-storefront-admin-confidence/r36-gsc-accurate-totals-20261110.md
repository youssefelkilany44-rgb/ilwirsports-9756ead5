# Spec 036 R36 — accurate GSC site totals, separate page sample (10 November 2026)

Owner screenshot registry remains **48**; this is technical remediation under SEO Insights, SEO Audit/Scan, Article Brain, traffic attribution and dashboard integrity annotations.

## Root cause
Read-only source audit of `src/routes/api/public/hooks/gsc-snapshot.ts` found it requested Search Analytics **by page**, `rowLimit=500`, then stored `clicks` and `impressions` as a sum of those *top 500 pages*. It also calculated site-wide CTR and average position as the **unweighted average** of per-page CTR and position, disregarding impression volume. Those are inaccurate site-wide metrics whenever pages have unequal impressions or >500 rows are available.

This finding is independent of the currently observed **0 clicks / 0 impressions** in the last 12 historical `gsc_snapshots` rows, and independent of the three small research keywords in `article_agent_memory`. Zero stored historical data does not prove the new property query has been executed or a ranking loss.

## Fixes
- [x] **R36-S1** Separate **authoritative property-aggregate query** (no page dimension; `aggregationType=byProperty`, one result) from the bounded **page-dimension query** (max 500 for top pages and sport/city groups). Store property-provided clicks, impressions, CTR and impression-weighted position, not averages across page rows.
- [x] **R36-S2** Validate both Google responses and their same-origin page URLs. HTTP non-200, missing connector auth, malformed metrics and inconsistent empty property / nonempty page records result in explicit **502**, with **no database upsert**. Official successful 200-without-rows represents observed zero, not an outage.
- [x] **R36-S3** Both connector requests are bounded with 15-second AbortSignal timeouts. Existing cron authentication, shared connected credentials, RLS and the one-day upsert key remain unchanged.
- [x] **R36-S4** HTTP result now returns `page_rows_observed` and `page_breakdown_may_be_limited`, never falsely representing a capped top-page list as full coverage. No API secrets or full user URLs in error response.
- [x] **R36-QA** Three scoped suites passed **16/16 tests**, including a new pure aggregate validator and route contract checks. `git diff --check` passed. Full TypeScript/guard/push awaited.

## Remaining proof
- [ ] **R36-L1:** GitHub protected `main` fast-forward and Lovable import/publish verified, then one live authenticated `ilwir-gsc-daily-snapshot` cron output after deployment with provider success and a DB row. Before that, historical zeros remain historical.
- [ ] **R36-L2:** Administrator Insights/Article Brain display uses updated exact metrics, with source date/freshness label; live GA4 attribution remains independently pending.
- [ ] **R36-L3:** GitHub daily read-only SEO test execution artifact, Search Console inspection of canonical eligible pages, store conversion and Google indexing remain independent external gates. No guaranteed ranking/indexing, no restricted Indexing API for regular pages.

## Source references
- Google Search Analytics API: https://developers.google.com/webmaster-tools/v1/searchanalytics/query
- Search Analytics reporting and data limitations: https://support.google.com/webmasters/answer/7576553
- Google people-first content guidance: https://developers.google.com/search/docs/fundamentals/creating-helpful-content
