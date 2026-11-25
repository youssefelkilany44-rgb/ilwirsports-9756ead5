# Agent04 → Agent01: D20 observation-truth compatibility handoff

Status: reviewed Agent04 source integrated by parent; native registry/discovery acceptance remains Agent01/05 work. This is separate from FCM/analytics and from the new paid-delivery job reader.

## Pinned evidence and ownership

- Agent04 source pin: 4f6f1c35c34877d35c3504ab2d420a9116b865af, base 0d5aa369ac6d15e5bafba8e19860ccc7e4846f90; worktree D:/app/ilwir-omnicommerce-agent04-observation-truth-r10 is preserved clean.
- Parent reports integration at 66ec3cdb18f9ed32d128f27e4e508cd99c7307c2 and inclusion in combined c5b82f8d. Independent reviewer confirmed all 41 non-HANDOFF blobs and the exact child HANDOFF append. The combined release guard, remote source and deployment receipts are separate parent/Agent05 gates.
- Actual Agent01 source inspected read-only on 2026-11-25 about 07:18 UTC: D:/app/ilwir-omni-agent01-r5, clean HEAD dd3550882216098b33cae871313d0955d1f7f318. Desktop read processes 37744 and 35400 returned terminal completion. The prior pre-compaction read result was truncated without a recoverable call/PID; a bounded fresh read-only inspection was performed, with no mutation retry.
- Agent01 retains src/lib/mcp/index.ts, src/lib/mcp/domains/legacy-policies.ts, src/lib/mcp/domains/registry.ts and its canonical webhook adapter. Agent04 made no edit to those files.

## Changed Agent04 contracts

src/lib/automation-jobs.ts keeps the existing AutomationJob and AutomationJobState names for UI callers, but states are now observed | failed | unknown. Summary keys are total, observed, failed, unknown. Each projected row has origin=unverified, bounded provider/event labels, recorded signatureValid/httpStatus, evidence, detail, updatedAt and the existing authorized order reference. This mixed observation projection is not the durable background-job API.

getAutomationJobs in src/lib/store-admin.functions.ts remains authenticated and requires the existing Store view permission through its local assertAdmin alias (assertPerm(..., view)); this is not the separate MCP admin/super_admin-only role contract. It returns at most 100 rows from webhook_events, with one sentinel, ordered created_at DESC then id DESC. The envelope is jobs, summary, source=webhook_events, direction=inbound_and_internal_observations, origin=unverified, scope=latest_observations, limit=100, has_more, checked_at and note. It reads mixed provider rows, redacts unrecognized provider/event labels and raw diagnostics, distinguishes a real empty array from unavailable/invalid evidence, and never invents queued/running/retrying/succeeded.

The same file's owned getStoreHealth observation block reads at most 200 last-24-hour rows plus one sentinel using the same mapper. Its webhook/automation health checks report fail when relevant recorded negatives exist, otherwise unknown; all-positive signature/HTTP fields do not establish trusted delivery or execution. It no longer says observations prove orders were not moved. Unrelated health checks and write authorities remain unchanged.

Evidence precedence: signature=false, HTTP4xx/5xx or a recognized HitPay internal-step failure stays failed evidence; the exact secondary-salt informational marker with recorded valid signature and 2xx is observed; arbitrary diagnostics, incomplete status and unverified combinations remain unknown. Even observed or failed rows do not establish end-to-end job, payment, fulfilment or provider-delivery outcomes. The mapper, both readers and admin.store.automation.tsx must ship together.

## Existing Agent01 canonical handler and schema

Canonical name remains store_get_webhook_deliveries. Handler src/lib/mcp/tools/store-get-webhook-deliveries.ts is imported as getWebhookDeliveriesTool at src/lib/mcp/index.ts:12 and included once in the registration array at line350. Registry metadata is built from actual registered handlers plus the explicit LEGACY_POLICIES entry; no second adapter/name/alias is requested.

Input: provider literal hitpay (default), limit integer1..100 (default25), optional bounded before cursor. Current authentication plus requireAdmin(ctx) precedes the privileged read. The query selects only id,created_at,event_type,signature_valid,http_status from webhook_events, filters provider=hitpay, uses created_at/id DESC with limit+1 and the exact audit cursor.

Output: deliveries array (max100), has_more, next_before, source=webhook_events, direction=inbound_and_internal_observations, provider=hitpay, note. Each row contains id, created_at, redacted/approved event_type, signature_valid, bounded-or-null http_status and origin=unverified. It excludes raw error text, payload and provider/payment/order identifiers. The note explicitly says rows mix inbound and internal observations and cannot prove external deliveries or capture/fulfilment. There is no AutomationJobState, getAutomationJobs dependency, execution-success classification, global job count or retry action.

The canonical MCP schema is already compatible with the observation-truth correction. Do not force the UI summary/state shape into this independent redacted HitPay-only response. UI and MCP have different documented provider/sample coverage; equal counts are not an acceptance condition. The legacy name is retained for compatibility.

## Exact requested Agent01 adaptation

Only a confirmed discovery metadata wording mismatch was found. src/lib/mcp/domains/legacy-policies.ts:121 groups store_get_feature_flags and store_get_webhook_deliveries with domain=merchant, access=admin, audience=ADMIN and authority=requireAdmin(ctx); narrow persisted record projection. Its current resource_scope is:
"authorized feature flags or redacted inbound HitPay webhook receipts only"

Please update only that resource_scope wording in the owning branch to:
"authorized feature flags or redacted HitPay inbound/internal observation rows with unverified origin only"

This keeps the shared feature-flag scope accurate and aligns discovery with the actual mixed ledger. No authorization, handler, input/output schema, registry algorithm, name or alias change is needed for this D20 contract. Regenerate any derived manifest only through the established Agent01-owned workflow and recheck the current candidate before integration.

## Acceptance and limits

1. Native registered tools/list contains the canonical handler once for current admin/super_admin and hides it from unauthorized principals. Metadata states mixed observations with unverified origin.
2. Native tools/call resolves the current registered handler and its published output schema, preserves cursor pagination and rejects malformed/null/unavailable sources instead of returning an empty healthy ledger.
3. An allowed 2xx/signature=true observation remains origin=unverified and is not described as paid, delivered, fulfilled or successfully executed. Recorded negative fields remain visible; raw diagnostics, secrets and provider/order/payment identifiers remain absent. No webhook replay, worker claim or provider write occurs.
4. The shipped admin route shows observed/failed/unknown counts only for the returned observation sample. Its health panel labels unavailable and all-positive-but-unverified evidence unknown; failed refresh hides old observation rows/counts. Existing workflow and free-product panels remain.
5. Agent04 focused evidence: 77/77 assertions across five files; green-04-receipt.json SHA256 2b64de0950bad5cc105f0c146fa6e52655029cda322cedc7277ddc40fc604187; scoped review-diff exit0; focused lint/format passes with no added baseline findings. Actual independent exact-pin review APPROVED, no confirmed P1/P2. Canonical review receipt INDEPENDENT_GROWTH_REVIEW_R10_20261125.md has D20 approved prefix 50470bytes/SHA256 dda4d1f931321cf6a7966d50ffbc28979608c9198312799707f0261df56e7fe3. Whole receipt later grew to62940bytes/SHA25629ec79d90da5097c98dd0a8fda11ea47b33860ba441f92cfea45f31141dd8bda.
6. No SQL migration, flag change, provider action, new live permission or schedule activation is required by this observation correction. Agent05 alone owns production migration/main/Lovable publication and signed-in production acceptance. No child deployment claim is made.

## Current Agent01 source SHA256

- src/lib/mcp/tools/store-get-webhook-deliveries.ts: 23c690095c82c7adf8480da34840946808cf9d55f76b4b6e86edee3093242396
- src/lib/mcp/index.ts: 34ed4342bd9e9301c85f49797689bc7617fde75833eb0951ceae31a378d39f8e
- src/lib/mcp/domains/legacy-policies.ts: 46e70ca2fe36f7259f85133d1a2147f4edef8f5fd35f6f477c19c1a2bd91cffa
- src/lib/mcp/domains/registry.ts: 74d35bd6fe2f5684a16e3f74049aeaf597ff3c43f28489eb01c72faa57163ee9
- src/lib/mcp/tools/_audit-page-cursor.ts: 2f5c64e388aa100b3c3af116191c24640616900cb48d55bd7435ff19d6f60368
