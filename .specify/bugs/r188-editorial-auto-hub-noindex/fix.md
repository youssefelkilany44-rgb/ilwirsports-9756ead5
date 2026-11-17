# R188 Bug Fix: published AI hubs incorrectly noindexed

- **Slug:** r188-editorial-auto-hub-noindex
- **Assessed:** ./assessment.md
- **Fixed source:** 2026-11-17 MYT
- **Status:** applied in isolated branch, production acceptance pending

## Summary
Restore the protected preview authentication broker revision guard removed by unrelated Lovable bot commit 06cdcdf1, and stop the product-specific unenriched noindex rule from swallowing CMS-approved original editorial hubs.

## Changes
| File | Action | Rationale |
| --- | --- | --- |
| src/integrations/supabase/previewAuthStorage.ts | Revert one unrelated bot commit | Preserve per-key monotonic revision guards against stale A→B→A login/logout response races |
| src/lib/admin-articles.functions.ts | Narrow product noindex classification | Exempt only auto=true, article_agent=hub, indexable=true, no product, no session |
| src/test/022-ad-public-article-metadata.test.ts | Three regression tests | Verify good hub allowed; incomplete hub denied; product/session impersonation denied |
| specs/036-storefront-admin-confidence/tasks.md | Release evidence | Distinguish actual CMS publications from wrong SEO meta and pending Google crawl |

## Verification
- Live read-only Playwright before change: three new guide URLs HTTP 200 with canonical + true noindex at both 375px and 1280px, despite metadata.indexable true and CMS published/readiness 91–100.
- Source database: R186 created 3 legitimate guides at 11:17, 12:17 and 13:17 MYT, 2,334–2,791 words each, production receipts all published.
- Focused R188 tests: see CI/local record before accepting release. Initial broader attempt had 12 focused passing tests but unrelated 023-session-article-page suite failed during mock import because createServerOnlyFn was absent in its shared @tanstack/react-start mock; this was not induced by edited app logic and is excluded from R188 focused suite.
- 8GB TypeScript, protected prepush guard, PR, exact Lovable SHA and public Meta robots recheck: required before production acceptance.

## Deviations from Assessment
None.

## Follow-up
Do not claim Search Console indexing until actual indexed verdict. Do not alter real production author copy or product/session robots policies. The content-quality audit separately found unsupported numerical/safety phrasing that the CMS readiness score cannot validate; strengthen evidence-led generation in a separate scoped task rather than padding or silently rewriting manual articles.
