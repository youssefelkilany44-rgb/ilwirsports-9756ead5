# Spec036 R212 — fair, bounded product-first article generation

Date: 19 Nov 2026 MYT. Base: GitHub main `51f2ebf8a73cb00f24b90ef49600efb2fab82e3b`. **Not yet merged, tested with full repository gate or deployed.**

## Why
The existing hourly `runAutopilotTick` always attempted a general SEO guide first. If it claimed any paid LLM generation, the product-specific lane deferred, even when an entirely new published catalog item had verified description and real image and no article. Product discovery could remain starved. Separately, pre-existing legacy product drafts without `manual_lock` could be treated as implicitly delegated and rewritten; this contradicts the owner's explicit manual-body preservation requirement.

## Preconditions
- Never write, adopt, publish or replace an existing manually authored article, even if it lacks an explicit `manual_lock`; only an already agent-owned blocked product article can be repaired with a saved prior revision, no more than 3 attempts.
- Sources must be `published`, active, publicly visible, not archived, description >=150 characters and at least one verified real image. Product claims cannot exceed source facts.
- Daily AI generation claims are durably bounded at <=10 per MYT date per kind. Guide and product LLM requests must never run in the same worker request. A completed or failed paid hero generation also takes the tick by itself.
- A provider slot remains spent after a failed call; no free reclaims of unknown attempts. Cron request time remains bounded. No extra paid AI calls during the preflight itself.
- Public CMS publication still needs article ownership, source safety, >=80 readiness, deduplication, a CAS draft write and sitemap/index notification. An indexing notification cannot guarantee crawling or indexing.

## Implementation
- `src/lib/article-product-priority-policy.ts`: pure `selectUnwrittenEligibleProduct` with read-only product catalog facts, no manual/adopted product article IDs; pure `productPriorityHasBudget` fail-closed on corrupt/exhausted ledger.
- `src/lib/article-product-priority.server.ts`: at most three DB reads, request-scoped; check today's durable paid product ledger, 40 recently modified real public products and 200 existing article-source rows across all statuses. On DB error, return no priority rather than infer a product should take a paid request.
- `src/lib/article-autopilot.server.ts`: skip the guide's paid generation only when a real unwritten eligible product has budget; prioritize that item above prior memory and demand score, while still running actual product deduplication. Never generate after a completed/failed hero or an editorial provider attempt.
- Product draft repair now demands `m.auto===true && m.article_agent==="product" && m.autopilot_status==="blocked"` plus no explicit manual lock and <=3 revisions; never adopts unauthored/legacy manual drafts.
- `src/lib/article-editorial-autopilot.server.ts` recognizes `deferred_for_product` as an honest non-attempt status, not a fictional publish receipt.
- `src/test/036-r212-product-first-autopilot.test.ts` checks selection, unsellable facts, depleted daily budget, non-starvation, preservation of manual drafts, and quality/privacy boundaries.

## Verification and rollout
- **15/15** static source-boundary checks on exact GitHub branch passed.
- **17/17** isolated pure product-priority runtime scenarios passed in the available V8 environment after compiling the small actual TS sections into JS; this is not repository `tsc`, native Vitest, staging execution, full gate or production acceptance.
- On 19 Nov production DB read-only: **82 published (1 linked product, 60 linked sessions), 12 drafts**; today's hub paid ledger: **1 completed, 3 failed, 1 skipped**. No live article/content mutations performed.
- Desktop Commander says monthly usage exhausted; do NOT retry/reconnect. GitHub Actions hosted compute/storage also exhausted pending separate budget authorization or 1 Dec reset. No guard bypass.
- Before a merge: protected full 8GB `node scripts/pre-push-main-guard.cjs` + focused R186/R196/R209/R211/R212 tests, code review (branch coexistence with separate R211 PR #136), normal merge expected-head, Lovable exact import, one prod deploy, 2/2 source-integrity and an actual cron receipt demonstrating product-first and intact guides/manual content.

## Open, not 100%
Neither R211 nor this R212 has been released. A durable webhook/event inbox with exact-once product-change processing, generated editorial claim-by-claim evidence review, explicit AI-visibility tracker opt-in/credits, web canonical/JSON-LD production proof, Google index confirmations and GA4 consented conversion attribution are separate work.
