# R188 Bug assessment — editorial hub wrongly noindexed
Date: 2026-11-17 MYT. Verdict: **valid, reproduced on public production**.

## Evidence
Three R186 original AI-assisted sports guides published 17 Nov with true CMS metadata.indexable, real publication receipts and readiness 91–100. All three return HTTP 200 and a matching canonical, but in live Playwright browsers at 375px and 1280px the HTML head contains robots="noindex,follow".

`getPublicArticle` in src/lib/admin-articles.functions.ts currently sets is_unenriched_product_article when metadata.auto is true and metadata.enriched is not true, even for article_agent="hub". R186 legitimate hubs have auto=true, article_agent=hub, indexable=true, without a product enriched marker. They therefore inherit the **product** noindex restriction incorrectly.

GitHub/Lovable bot commit 06cdcdf1 titled "Work in progress" simultaneously removed the preview-auth storage revision guard, a prior protection against stale A→B→A broker login/logout races. Only src/integrations/supabase/previewAuthStorage.ts was affected; this is a regression unrelated to user-requested R187 GA4 sync.

## Proposed remediation and tests
- For the product noindex Boolean exempt only a generated article explicitly article_agent=hub and indexable=true with no product link and no session_article tag. All legacy auto product and private session stories retain existing fail-closed indexing.
- Add integration tests to getPublicArticle proving only authorized hubs lose the product noindex flag, without exposing metadata; test missing, false, or string "true" indexability and misclassified product/session articles.
- Revert bot commit 06cdcdf1 by normal Git revert on a new branch (not rewriting history), preserving the prior preview-auth revision check.
- Run source and regression tests, protected 8GB TypeScript, migration/auth/lockfile/diff prepush guard, review PR and sync exact Lovable SHA. Check HTML robots after actual live deployment.

## Boundaries
No production article copy, CMS statuses, privacy policies, player/host payments, auth sessions, or database rows are edited. Removing noindex is not a Google indexing guarantee. Factual quality of published AI text is a separate review gate.
