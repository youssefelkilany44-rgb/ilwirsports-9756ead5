# Agent 04 lane manifest — Round 2
Branch: feat/omnicommerce-04-growth-automation
Verified starting remote: 5fb9862bc8650f586237e4ad8ea291e30179f9c0
Owner: Agent04; integration/migration/deployment owner: Agent05.
State: source implementation; no production mutation or deployment.
Round2 scoped requirements and convergence: specs/omnicommerce-agent04-growth/{spec,plan,tasks}.md. Standalone original master not available in inspected sources; Agent05 STATE also identifies this gap. No claim of full domain completion.

## Delivered
- Persistent workflow definitions, version CAS, actor/request idempotency, scheduled daily/weekly and provisional product audit triggers, conditions, ordered allow-listed catalog_snapshot, article_snapshot and article_research actions. SQL transaction-local execution, rollback on interruption, retry/backoff and dead-letter receipts, stale publication suppression, cancellation, bounded history.
- Existing admin automation route renders workflow editor/history; admin server command and two signed/guarded MCP tools. No outbound sends, arbitrary execution, payment changes or new scheduler.
- Older eligible unlinked product candidate planner, existing Article Brain integration, current product version fence, committed CMS publication receipt. Prior event association is explicitly not causal. CMS transition does not prove public HTTP, sitemap or Google index.
- Request receipt lookup by actor + request UUID; UI keeps ambiguous request UUID for safe retry.

## Files / coordination
- src/components/admin/OmniWorkflowPanel.tsx; src/routes/admin.store.automation.tsx; src/lib/omni-workflow-policy.ts; src/lib/omni-workflow.functions.ts.
- src/lib/mcp/tools/store-list-workflow-runs.ts; store-manage-workflow.ts; admin-article-agent-status.ts; src/lib/mcp/domains/agent4-growth.ts.
- src/lib/article-autopilot.server.ts; article-autopilot-policy.ts; article-product-priority.server.ts.
- Agent01/Agent05: register exported agent4GrowthModule once using shared registry. Do not duplicate existing admin_article_agent_status. Agent02: canonical transactional producer, product version and gallery revision contract needed; current audit adapter is provisional.
- Agent05: apply pending migrations in order only after review and isolated full-chain verification; no direct production application by Agent04.

## Migration and rollout
- Objects: article_product_event_receipts (prior), omni_workflows, omni_workflow_runs, omni_workflow_commands, service-only workflow control/tick RPCs, article_product_publication_receipts, candidate RPC, source fence and CMS receipt triggers.
- Enable only after schema and runtime verification: ILWIR_AGENT_PRODUCT_EVENT_RECONCILIATION=1, ILWIR_OMNI_WORKFLOWS_ENABLED=1, ILWIR_AGENT_PRODUCT_BACKFILL_ENABLED=1. Existing authenticated hourly Article Brain hook; no new cron.
- Rollback: disable flags, pause workflows; preserve receipts; forward-only corrective migration following Agent05 review. Do not drop evidence.
- Verify admin/anon grants, actual deployed SHA, scheduler receipts, workflow isolated dry run and step records, stale event replay, public article URL and sitemap separately.

## Evidence / remaining
- Latest focused suite 24/24 across five files (workflow SQL 6, prior events SQL 2, backfill SQL 4, MCP handlers 4, product-first 8); earlier lifecycle/status regression 19/19, overlapping cases not additive.
- Full TypeScript and independent reviewer outcome require explicit result; source tests are not deployment acceptance.
- Still open: canonical event and external leases/transaction identity, causal event-to-publication binding, published claim repair, actual provider actions, full workflow actions/conditions and history pagination, analytics/SEO/marketplace/consent campaign workflows, failure notifications, production acceptance. No external credentials assumed.

## Migration file hashes
- supabase/migrations/20261124102700_omnicommerce_article_product_event_receipts.sql SHA256 F11C964C11AF029337FF401EEB5B6D2B83387D19491EB29327C48DB1343C8C37
- supabase/migrations/20261124183050_omnicommerce_workflows.sql SHA256 0099A5EBE4485FAAE6ED4D38ACDC37F4728AE3AC44E636C64FB392CFAF29D63A
- supabase/migrations/20261124183100_omnicommerce_article_backfill_receipts.sql SHA256 39E3C7DCDB4AC01DE33D06034E0D4BD7FE3617EA40A17683E17B3E931CD77761

## Round 3 slice A — Spec038 T009/T017
- Exact master: integration 8180f6ae82208e8150bf98dfc922b6ad507ee127, 593 lines, requirements.json and tasks.md read; 141 named capabilities across assigned domains. Start SHA 0a4ecc21d31c8e5f163080c81ed8f1d597a73590. T009/T017 remain in progress, not complete.
- Agent05 reservation #186 comment 7129953011: production candidates absent, workflow migration renamed from 183000 to exclusive 183050; Agent02 retains variant reservation fence 183000. Updated fixture and checksum above. Apply only via Agent05, flags stay disabled.
- Workflow: immutable one-time retry child, ack, cursor filtering, MYT daily execution budget/version, per-tick cap, internal catalog inventory/price parity/order-ledger/article-job diagnostics. All local SQL; no outbound or financial effects. UI and existing MCP operations expanded.
- Store Brain: authoritative paged captured/refund ledger reconciliation by currency; MYT comparable order-creation cohorts, net captured value (not merchandise net sales), AOV, registered returning/repeat buyers, null on missing evidence; no profit without historical costs. MCP store_get_brain_finance, existing Brain UI. Agent01 register module once.
- Evidence: 18 finance/revenue/source-health tests + 12 workflow SQL/MCP tests passed; native PostgreSQL disposable DB two backend busy-lock/rollback/exactly-once completion and budget/permission checks passed exit 0 (scripts/test-omnicommerce-growth-native-pg.sh). Full integrated TS and release guard pending Agent05 exclusive slot.
- Canonical producer contract received #186 comment 7130056340: service-only store_omni_events_v1 view over existing audit ledger, monotonic aggregate revision, opaque transaction identity; no new producer. Consumer migration reservation requested; no production DDL. All existing feature flags remain off.
- Convergence: remaining canonical dispatch/lease, product/media revision fence, article HTTP evidence, provider feeds and consent-gated campaigns, full task inventory and deployed acceptance remain open.

## Round 3 slice B — canonical delivery and feed truth
- Base pushed SHA 1ddb0c59b04692c9c59a512a8c8b71df4163ef87; this checkpoint is the commit containing this manifest.
- Agent02 producer contract #186 comment 7130056340 and actual candidate from 9138af1bc804d87eed9a07763391e676cf7881bb (#7130242892), SHA256 6501D7F04AF2E417774F49ABB2F4C36AFEA42151BF644FF2B21DD994E1C15D05. Producer/consumer version allocation still pending. Consumer is intentionally outside migration runner: specs/omnicommerce-agent04-growth/canonical-consumer.sql SHA256 39A245C2C58054B5396689BFEF22DBBA9AA0318875E155773806CEB85E5EB0EF.
- Canonical claim, immutable event identity, fenced lease, expiry/reclaim, retry/dead letter, revision checks using producer aggregate advisory key, late-commit discovery, same-transaction sibling events, and transaction-local durable dispatch. Dispatch receipts are not effect/publication/provider receipts. Existing article content preserved. Commerce event trigger allowlist expanded; financial actions remain diagnostics only.
- Unapplied reserved workflow 183050 supersedes slice A checksum (new hash above); tick now accepts integer,boolean legacy-mode arguments. Existing cron hook chooses canonical vs legacy without fallback; canonical jobs cannot execute in legacy mode. All flags OFF. After approved workflow + producer + consumer migrations and full integration, Agent05 can verify then set ILWIR_OMNI_CANONICAL_EVENTS_ENABLED=1 and appropriate existing flags; disable legacy product reconciliation during canonical rollout. Do not enable in absence of schema, actual producer/consumer integration and scheduler receipts.
- Feed preview/diff now fail on unavailable load instead of fabricating empty catalog results.
- Independent read-only fresh-context reviewer returned four findings: expiry fence, dispatch vs effect evidence, concurrent producer revision, native coverage. Final lease expiry predicate and transaction rollback, distinct effect job/retry test, producer advisory lock and native contention/recovery added. Native PG script passed both independent workflow rollback/quota/ACL and producer contention/one-research-receipt scenarios. Contract fixtures do not prove actual integrated producer.
- Agent05 exclusively owns full integrated TypeScript/build/deploy. No production schema or feature flags changed. T009/T017 remain open: actual producer migration chain, source/media revision publication fence, event-to-article generation/HTTP evidence, remaining provider adapters, analytics and consent workflows, browser and production acceptance. Gemini CLI was blocked by existing configuration BOM; no user config changed. Fresh-context specialist review used Codex.
- Final post-correction focused suite: 41/41 in 7 files, exit 0; native independent-backend PostgreSQL script exit 0. These are local source/fixture results, not production acceptance.
