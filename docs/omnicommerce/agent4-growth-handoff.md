# OmniCommerce Agent 04 — growth automation handoff
Date: 2026-11-24 MYT
Branch: feat/omnicommerce-04-growth-automation
Baseline: 34a9ffd7c40288ed359d3195bb11bd9a9414060c
Status: partial source implementation, not production acceptance.

## Audit
Existing Article Brain, editorial memory, verified product gallery, private AI claims, weekly reporting, GSC snapshot/inspection, product publication effects, Store Brain, wishlist alerts, marketplace import/export and feed drift are reused. Existing automation screen is a webhook receipt projection, not a general workflow engine. Standalone OmniCommerce master document was not found; supplied Agent 04 mission and current repository specs are the available scope. Spec036 tasks.md has 816 checked and 479 unchecked top-level checkbox lines at baseline; this is not the count of owner annotations. R227 publication effects and R230 historical scheduler receipts are prior evidence only. Both connected Article Brain status calls returned internal tool errors in this session. No current live receipt is claimed.

## Delivered source
- Existing worker recovers stale hero processing leases (15 min, bounded 20-row scan) and checks row version before claim, attachment and finalization; existing three-attempt cap and daily spend claim preserved.
- Protect manual and legacy product drafts; compare-and-swap for blocked metadata, publication and withdrawal; request sitemap on confirmed withdrawal.
- Refuse nonpublic, archived or disabled publication effects, including MCP retry. No real notification or provider call in tests.
- Reconciliation adapter reads committed store_audit_log product.publish records (from existing publish_product_atomic authority), rechecks current catalog, preserves linked articles and existing memory, records one consumption outcome per audit UUID. This is an interim audit adapter, not the canonical cross-domain event bus. Audit log is not a signed event envelope. Agent2 must confirm canonical producer before claiming full event contract.
- Reuse admin_article_agent_status for event consumption receipts, separately from publication or indexing. No new tool names or protocol changes.

## Agent 5 migration / schedule
Apply only after review: supabase/migrations/20261124102700_omnicommerce_article_product_event_receipts.sql. Requires existing article_agent_memory, store_audit_log, products, articles. New table is RLS-enabled and service-role read only; SECURITY DEFINER function service-role execute only. No cron registration, production DML, customer messaging, or catalog price mutation. Enable hosted ILWIR_AGENT_PRODUCT_EVENT_RECONCILIATION=1 only after schema verification. Default off, dry-run skips. Existing hourly Article Brain cron is the caller; no browser or new schedule. Cap 20 per tick, DB function cap 50. Rollback: disable flag and revert source; retain private receipts. Do not delete history. Verify actual cron and worker execution, and receipt IDs after deployment, not config alone.

## Integration contracts
Agent2: canonical product.published event must include stable event_id, product_id, occurred_at, schema version, source authority and idempotency key; durable transaction with catalog publish; no prices copied to editorial memory. Adapter maps existing audit UUID, product ID and current catalog state. Product updated/disabled/unpublished events and source version remain open. Replace/bridge adapter when Agent2 event contract is finalized; avoid competing producers.
Agent3: reuse existing hero job/attachment; coordinate version fencing, media rights and canonical presentation. No independent image pipeline.
Agent1: existing registry names to retain: admin_article_agent_status (admin read), admin_article_agent_plan (admin scoped planning), store_list_articles (existing authorization), store_update_article (existing authorization), store_create_article (existing authorization), store_rerun_publish_effects (guarded consequential effects), store_operations_health (existing authorization). Verify actual registry roles before integration; do not duplicate definitions. Shared module contract is in Agent1 working tree, not finalized here.
Agent5: full guard, integrated schema types, canonical registry and production deployment are separate gates.

## Acceptance evidence
77/77 focused unit tests across seven files passed after fixing incomplete fixture visibility and misleading manual-draft expectation; 2/2 PGlite SQL tests passed (role denial, bounded consumption, duplicate replay, manual article and existing memory preservation, nonpublic exclusion). These are local tests, no live provider. Final TypeScript/branch review evidence recorded separately in chat/release report. No claim that all acceptance scenarios are complete.

## Still open
- Canonical event producer contract; durable article job leasing, bounded per-product retries and actual DLQ, job correlation from event to public CMS receipt. Existing memory prioritization scans only a bounded recent catalog window; ensure older queued IDs cannot starve. Product fact-change partial updates without unrelated rewrite and transactional recheck at final publication need additional work.
- Actual public article, canonical, sitemap, GSC inspection, live receipt on isolated QA product; real scheduler and PC-off verification. Google indexing/rank/AdSense not guaranteed.
- Product/collection/page SEO audit and supported merchant feed diagnostics.
- Store Brain reconciled net revenue/refunds, retention, attribution, experiments, actual GA4/GSC and marketplace provider data; no autonomous financial actions.
- Authorized Shopee/TikTok/Lazada seller templates/API verification, import field mapping, media rights and feed acceptance with actual provider receipts.
- General durable trigger-condition-action engine, preview/activation/pause, retry/DLQ, consent/unsubscribe suppression, provider health, weekly reporting delivery, actual receipt tests. No real customer campaign in QA.
- Full Agent1 shared registry integration, manifests, external credentials, all outstanding Spec036 acceptance gates.

## Research references
Shopify Flow: https://help.shopify.com/en/manual/shopify-flow
Shopify developer MCP: https://shopify.dev/docs/apps/build/devmcp
Google Search Central sitemap: https://developers.google.com/search/docs/crawling-indexing/sitemaps/overview
Google restricted Indexing API: https://developers.google.com/search/apis/indexing-api/v3/using-api
Google Merchant Center product data: https://support.google.com/merchants/answer/7052112
Semrush keyword research methodology: https://www.semrush.com/kb/
MCP: https://modelcontextprotocol.io/specification/
Provider authorization and category-specific current seller templates require account access and independent acceptance; no upload success claimed.
