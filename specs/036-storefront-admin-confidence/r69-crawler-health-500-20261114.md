# R69: public crawler-health HTTP 500 — direct server implementation (2026-11-14 MYT)

## Phase A — evidence
After R67/R68 GitHub PR #44 was merged (main e772437ee), Lovable published deployment
f1f4fba6-940b-43f8-b8c2-1743b16c120b. Public homepage/blog returned 200
with review-only publisher code, and `ads.txt` returned 200.
However `GET https://ilwirsports.app/api/crawler-health` consistently returned
HTTP 500, JSON `{"ok":false,"error":"Server function info not found for ..."}`.
That is an unexpected RPC-registry error, not an AdSense rejection or SEO diagnosis.
The TanStack server route was awaiting `getCrawlerHealthStatus()`,
a `createServerFn` RPC wrapper, inside its own HTTP GET server handler.
TanStack docs distinguish external HTTP routes from app RPC functions:
https://tanstack.com/start/latest/docs/framework/react/guide/server-routes
https://tanstack.com/start/latest/docs/framework/react/guide/server-functions

## Phase B — source
- Extract underlying diagnostic to `computeCrawlerHealthStatus(): Promise<CrawlerHealthReport>`
  (server-side logic and behavior preserved).
- Public route awaits the direct function. Existing `getCrawlerHealthStatus`
  serverFn wrapper retained for potential app callers; its compiled hash is not
  needed to satisfy the external GET.
- Unexpected errors return a stable, non-leaking `crawler_health_unavailable`
  code instead of server function hashes/internal details.
- No database migrations, article content, payment sessions, ad serving or XP modified.
- Checks still cover ads.txt, sitemap origin, thin hub index policy and canonical domain.
- If underlying provider data fails, a diagnostic HTTP 503 is expected rather than
  masking it as a success or a registry HTTP 500.

## Phase C — verification/release
- 3 new regression tests plus 18 existing crawler-health/SEO contract tests: 21/21 PASS.
- `git diff --check` clean; `node scripts/review-diff.cjs` 0 findings.
- Complete protected TypeScript/pre-push guard, PR/merge and exact Lovable import/
  deployment before marking release checked. Follow repo AGENTS release law.
- This is an **existing SEO health defect** derived from real deployment QA, not
  a new owner screenshot annotation.

## Phase D — acceptance
- Fetch `/api/crawler-health` on production with a fresh request. Expect 200
  with four true checks or honest 503 with structured per-check failure.
- Confirm no `Server function info not found` response, no stack leakage,
  no change to ads on /sessions, /deen, /checkout; ensure blog/head metadata.
- Cross-check site version: /version.json can report "unknown" even when
  x-deployment-id and new behavior confirm a deployment. Do not invent commit SHA.
