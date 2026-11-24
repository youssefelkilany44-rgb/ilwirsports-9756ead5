# Spec 037 — Agent 3 import jobs and seller preflight: integration handoff

24 Nov 2026 MYT. This handoff covers A04/A05/A06/A10 only; not production installation.

## Changes
- New private `store_import_jobs` ledger migration `20261124054500_spec037_import_job_attempts.sql` with service-role-only RPC grants, bounded attempts, 30s/2m/10m retry delays, worker row locking, preview/draft authorization separation and immutable request identity. The cron endpoint remains opt-in by config.
- Import history/status and classified retry/error receipts, with a source/actor-bound draft-preserving workflow.
- TikTok MY / Shopee MY per-category seller preflight; missing category templates, mandatory attributes, image reuse rights or shipping selections are rejected with explanations, never silently converted to accepted rows.
- TypeScript fix: use `Set<string>` for comparing untrusted seller-required-field strings against literal-union spreadsheet column keys. This **does not** relax the allow-list.

## Current verified local gates
- Full TypeScript `tsc --noEmit` with 8 GB heap exit 0 (after the one typed-column correction).
- Focused new Vitest suites 20/20 passed.
- Native PostgreSQL 18 concurrency/permissions/consent/receipts 12/12 passed with disposable database, no production access.
- Diff-check and repository diff review zero findings.
- Previous gift-engine native 15/15 and broader Agent 3 116/116 are earlier separate receipts, not rerun as part of this final microfix.

## Release blocks
- Migration not applied to production; service-role-only grants must be independently checked in staging.
- Real Firecrawl/Apify extraction still not proven; the Lovable workspace lists Firecrawl/Apify in connector catalog but that alone does not prove configured provider credentials or successful extraction.
- Actual Shopee/TikTok accepted uploads and template-category parity remain unproven.
- Do not activate cron retries automatically before a staging failed URL → authorized retry → private draft journey passes. Never infer review or LIVE_ACCEPTED from source tests.

Agent 5 must integrate this SHA with Agent 1's financial authority, Agent 2's storefront and Agent 4 MCP without overwriting shared files, stage migrations in dependency order, preserve rollback protections and verify real provider/browser flows. No direct production DDL, product publication or payment mutation was performed in this slice.
