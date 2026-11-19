# Spec036 R221 — truthful SEO/AEO/GEO Article Brain evidence and sitemap failure safety

## Production baseline, 20 November 2026, MYT

- R220 merged GitHub main SHA 73f9cf4336dd1cc9f42babf96c9be971c773b28f
  and Lovable deployment request b91740f4-7611-4453-a017-53ec1d5687a2
  passed public session/article/sitemap and mobile guest privacy acceptance.
- At first inspection: 88 published articles, 12 drafts, 28 currently
  indexable published articles, 60 intentionally noindex session stories.
- GSC URL Inspection stored 78 mixed-site URL observations, including six
  Google PASS URLs. The eligible-article-only join is **22 inspected out
  of 28 eligible, zero confirmed indexed, six uninspected**. The six Google
  PASS URLs from other sitemap sections MUST NOT be counted as article wins.
- The existing admin Agent panel displayed only the last 32 mixed-site
  observations, so its count was not a valid eligible-article census.
- The existing sitemap-articles.xml silently returned HTTP 200 and an empty
  <urlset> on database read error or partial list, which is dishonest to
  crawlers and monitoring. Other sitemap routes already fail 503 no-store.
- The current R217 editorial worker allows five Malaysia-day hub generation
  slots by default, hard max 10. A claimed/failed/quality-skipped AI slot
  does not prove publication, and pg_cron scheduling success is independent
  of a CMS article receipt. The first live 20 Nov MYT hourly completions
  were basketball-court-sharing-etiquette-guide at 00:17 and
  futsal-friendly-goalkeeper-rotation-plan at 01:17, both with readiness
  100 in persisted receipts.

## Implemented

1. One pure, shared isSitemapEligiblePublishedArticle predicate uses the
   published status, safe article slug, session-story explicit eligibility,
   and any non-session editor's explicit indexable:false. Missing legacy
   non-session indexable flag still means public; manual noindex is respected.
2. Article XML now checks the **exact DB count** against returned rows,
   uses a finite bounded query, and returns renderSitemapUnavailable
   (HTTP 503, Cache-Control no-store, Retry-After 300) when DB is down,
   returns an error, truncates its list or throws. No empty success.
3. Admin getArticleAgentStatus remains requireSupabaseAuth + assertAdmin,
   now reading the COMPLETE published article inventory and COMPLETE persisted
   GSC inspections using count-exact checks; it reports unavailable on
   partial reads, rather than false zeros. It does NOT call Google or spend
   credits when viewed.
4. A pure reconciliation counts eligible, excluded, inspected, Google PASS,
   inspected-not-confirmed, uninspected and stale observations. URLs outside
   the current eligible article set are never included in the denominator.
   Provides first twelve nonindexed investigation candidates with safe
   action labels from the existing deterministic R211 recovery classifier.
5. Admin shows the scoped article dashboard and today's actual Malaysia-day
   hub generation receipts. A completed row counts as published only if its
   persisted detail JSON explicitly confirms published:true. Failed,
   quality-skipped, in-flight and unverified-complete claims remain distinct.
   The daily AI budget is unchanged; this is NOT five guaranteed articles.
6. No manual content, source references, AI provider prompts, cron schedule,
   GSC indexing state, payment/user state, sitemap indexability, R220 host
   notes or other private data are altered.

## Release acceptance

- New policy and actual mock-server sitemap regression tests prove database
  error/exception/truncation -> HTTP 503 no-store, true public/indexable
  pages -> correct 200 XML; never expose manual noindex or private stories.
- Regression sample reproduces 28 eligible / 22 inspected / 0 confirmed,
  and six unrelated indexed URLs do not contaminate article metrics.
- Today hub ledger distinguishes completed/published:true from all other
  spent attempts; error or truncated query renders unavailable.
- Existing GSC R211 classification and R217 editorial tests pass.
- Protected Windows 8 GB pre-push main guard must PASS TypeScript, guarded
  auth/SSR invariants, migration scan, frozen lockfile and code review.
  Do not run a local full Vite production build; use the exact Lovable
  imported GitHub merge and one deploy.
- Postdeploy verify matching x-deployment-id, public article sitemap XML
  count equal to currently eligible DB article rows, five owner-requested
  article URLs, two new automatic guides, and R216–R220 premium session,
  slug/review, login and guest privacy paths. Admin authenticated visibility
  must be tested independently; a public HTTP 200 is not auth proof.

## AEO / GEO and remaining external dependencies

Google's guidance says AI Search features depend on indexed, eligible
people-first pages; there is no separate special schema or llms.txt promise,
and ordinary blogs cannot use the restricted Google Indexing API.
References:
https://developers.google.com/search/docs/fundamentals/ai-optimization-guide
https://developers.google.com/search/docs/appearance/ai-features
https://developers.google.com/search/apis/indexing-api/v3/quickstart

The OpenSEO AI visibility tracker is configured but currently disabled,
with zero observed citations. Do not enable paid recurring checks without
the owner's explicit credit approval. The connected GA4 property receives
R187 session_join_confirmed and host_session_created when consent allows,
but these are not marked as GA4 key events; account-owner property-level
Editor action is required. Authenticated paid/free joining, host recap
submission and end-to-end OAuth remain separate acceptance tasks.

This is a quality/measurement release, not a guarantee of Google indexing
or AI-answer citations. Historical Search Console and crawl statuses must
not be presented as current entire-site coverage.
