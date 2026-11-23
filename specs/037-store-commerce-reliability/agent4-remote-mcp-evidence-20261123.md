# Spec 037 — Agent 4 remote commerce evidence and checklists

**Owner:** Agent 4 MCP/auth/remote adapters/hosted operation. **Coordinator:** Agent 5.
**Date:** 2026-11-23 MYT. **Base:** PR #177 head `e651c8ccf57edb7b9b85547573d2fbf0b6fcd704`.
**Isolated worktree:** `D:/app/ilwir-spec037-agent4` on `feat/037-agent4-hosted-mcp-20261123` (development only; not production dependency).

## Truth and scope

This dossier does NOT change the canonical owner 19-annotation ledger or declare any family complete. The nine checks below require end-to-end family coverage, not a single sample tool. No checked lines are inherited from source declarations or historical claims.

**Current connected live evidence:**

- `ilwir` Echo: PASS, exact round-trip. Duplicate `ilwirsports` Echo: FAIL, internal tool error. Do not uninstall the working connection.
- Authenticated `ilwir` read calls returned valid results: `admin_store_overview`, `admin_list_products`, `store_operations_health`, `admin_get_recent_store_errors`, `store_manage_marketing(action=overview)`, `store_list_orders(limit=3)`, `admin_get_channel_feed_status`, `admin_list_notification_campaigns`, `admin_payments_health`, `admin_get_store_analytics(7d)`, `store_sales_report`.
- `store_create_product_from_json(dry_run=true)` returned a PRIVATE hypothetical [QA] product with `status=draft`, `is_active=false`, `catalog_visible=false`. No product was actually created; do not count as write acceptance.
- `admin_store_overview.orders.gross_cents=823200` is an all-status sum and is NOT live captured GMV. The separately read seven-day analytics and 30-day paid-sales report showed 0 paid order revenue for their respective windows; reconcile with Agent 1/5.
- `admin_payments_health` returned runtime/settings mode `live` and environment mode `sandbox`, alongside readiness that does not equal verified provider payments. Agent 1 must reconcile this before live-money claims. No credential values recorded.
- Unauthenticated `https://ilwirsports.app/mcp` answered HTTP 401 with `WWW-Authenticate` referencing the correct canonical protected-resource metadata URL. Valid challenge is NOT proof that the duplicate connector uses valid OAuth.
- Lovable project reports `ready` and deployed/public; its source was `ceac735c9b2e71570bc150f8ac19d5258a59cde2` at R0. PR #177 was open/draft, unmerged. Deployment SHA and laptop-off execution unverified.
- Local source contains `defineMcp` OAuth issuer with Supabase JWKS verification, stable resource `https://ilwirsports.app/mcp`, `requireOAuthClientClaim:true`; do not weaken it. Source has rich tools, but registration does NOT prove client exposure.
- Agent 4 local diagnostic adds `store_remote_health` v1; requires merchant role through the existing `requireStaff`, exposes no tokens or user identifiers, and warns explicitly that each family still needs its own connected verification.

## Current phase evidence

- **R0:** read AGENTS.md, root HANDOFF, PR #177 Spec/Plan/Tasks/owner register/matrix, V4 prompts, source index and tools; isolated worktree created.
- **A — specify/clarify/plan/tasks/analyze:** use the existing Spec037 requirements/plan/tasks/analysis as the owner contract; A08 mini-slice is read-only OAuth-role health and accurate capability discovery. Ambiguity resolved: an alias failing before Echo cannot be called an application tool failure without transport/audit evidence.
- **B — implement:** new read-only health tool and 16-family source-discovery registry with negative assertions against false acceptance; no business service, SQL, payment or catalog mutation. Source/test results recorded below once run.
- **C — review/release:** pending focused tests, TypeScript, independent diff review and protected guard. No merge/deploy permitted without passing review and coordinator convergence.
- **D — live acceptance:** awaiting safe reviewed release, authenticated role matrix, remote-client re-discovery, actual authorized writes and independent hosted PC-off proof.
- **E — operations:** hosted queue, retries, notification and dead-letter tests not accepted.

## 16-family acceptance checklist

All checks below begin **unchecked** deliberately. Partial safe reads are in the evidence section; they do not satisfy an entire family.

### 1. Catalog products and variants
- [ ] Source API identified end-to-end
- [ ] MCP tool implemented/repaired for full family
- [ ] OAuth scope and intended role tested
- [ ] Actual remote read tested for full family
- [ ] Actual authorized write tested where applicable
- [ ] Preview and confirmation tested
- [ ] Durable audit receipt checked
- [ ] Hosted execution independently verified
- [ ] Production acceptance proven

### 2. Inventory and reservations
- [ ] Source API identified end-to-end
- [ ] MCP tool implemented/repaired for full family
- [ ] OAuth scope and intended role tested
- [ ] Actual remote read tested for full family
- [ ] Actual authorized write tested where applicable
- [ ] Preview and confirmation tested
- [ ] Durable audit receipt checked
- [ ] Hosted execution independently verified
- [ ] Production acceptance proven

### 3. Collections
- [ ] Source API identified end-to-end
- [ ] MCP tool implemented/repaired for full family
- [ ] OAuth scope and intended role tested
- [ ] Actual remote read tested for full family
- [ ] Actual authorized write tested where applicable
- [ ] Preview and confirmation tested
- [ ] Durable audit receipt checked
- [ ] Hosted execution independently verified
- [ ] Production acceptance proven

### 4. Bundles and gift offers
- [ ] Source API identified end-to-end
- [ ] MCP tool implemented/repaired for full family
- [ ] OAuth scope and intended role tested
- [ ] Actual remote read tested for full family
- [ ] Actual authorized write tested where applicable
- [ ] Preview and confirmation tested
- [ ] Durable audit receipt checked
- [ ] Hosted execution independently verified
- [ ] Production acceptance proven

### 5. Imports and extraction jobs
- [ ] Source API identified end-to-end
- [ ] MCP tool implemented/repaired for full family
- [ ] OAuth scope and intended role tested
- [ ] Actual remote read tested for full family
- [ ] Actual authorized write tested where applicable
- [ ] Preview and confirmation tested
- [ ] Durable audit receipt checked
- [ ] Hosted execution independently verified
- [ ] Production acceptance proven

### 6. Pricing and discounts
- [ ] Source API identified end-to-end
- [ ] MCP tool implemented/repaired for full family
- [ ] OAuth scope and intended role tested
- [ ] Actual remote read tested for full family
- [ ] Actual authorized write tested where applicable
- [ ] Preview and confirmation tested
- [ ] Durable audit receipt checked
- [ ] Hosted execution independently verified
- [ ] Production acceptance proven

### 7. Orders and fulfilment
- [ ] Source API identified end-to-end
- [ ] MCP tool implemented/repaired for full family
- [ ] OAuth scope and intended role tested
- [ ] Actual remote read tested for full family
- [ ] Actual authorized write tested where applicable
- [ ] Preview and confirmation tested
- [ ] Durable audit receipt checked
- [ ] Hosted execution independently verified
- [ ] Production acceptance proven

### 8. Customer support / CRM
- [ ] Source API identified end-to-end
- [ ] MCP tool implemented/repaired for full family
- [ ] OAuth scope and intended role tested
- [ ] Actual remote read tested for full family
- [ ] Actual authorized write tested where applicable
- [ ] Preview and confirmation tested
- [ ] Durable audit receipt checked
- [ ] Hosted execution independently verified
- [ ] Production acceptance proven

### 9. Marketing and email campaigns
- [ ] Source API identified end-to-end
- [ ] MCP tool implemented/repaired for full family
- [ ] OAuth scope and intended role tested
- [ ] Actual remote read tested for full family
- [ ] Actual authorized write tested where applicable
- [ ] Preview and confirmation tested
- [ ] Durable audit receipt checked
- [ ] Hosted execution independently verified
- [ ] Production acceptance proven

### 10. Store Brain recommendations
- [ ] Source API identified end-to-end
- [ ] MCP tool implemented/repaired for full family
- [ ] OAuth scope and intended role tested
- [ ] Actual remote read tested for full family
- [ ] Actual authorized write tested where applicable
- [ ] Preview and confirmation tested
- [ ] Durable audit receipt checked
- [ ] Hosted execution independently verified
- [ ] Production acceptance proven

### 11. Analytics and financial reporting
- [ ] Source API identified end-to-end
- [ ] MCP tool implemented/repaired for full family
- [ ] OAuth scope and intended role tested
- [ ] Actual remote read tested for full family
- [ ] Actual authorized write tested where applicable
- [ ] Preview and confirmation tested
- [ ] Durable audit receipt checked
- [ ] Hosted execution independently verified
- [ ] Production acceptance proven

### 12. Marketplace channels and exports
- [ ] Source API identified end-to-end
- [ ] MCP tool implemented/repaired for full family
- [ ] OAuth scope and intended role tested
- [ ] Actual remote read tested for full family
- [ ] Actual authorized write tested where applicable
- [ ] Preview and confirmation tested
- [ ] Durable audit receipt checked
- [ ] Hosted execution independently verified
- [ ] Production acceptance proven

### 13. Catalog publishing and rollback
- [ ] Source API identified end-to-end
- [ ] MCP tool implemented/repaired for full family
- [ ] OAuth scope and intended role tested
- [ ] Actual remote read tested for full family
- [ ] Actual authorized write tested where applicable
- [ ] Preview and confirmation tested
- [ ] Durable audit receipt checked
- [ ] Hosted execution independently verified
- [ ] Production acceptance proven

### 14. Payment-readiness / settings
- [ ] Source API identified end-to-end
- [ ] MCP tool implemented/repaired for full family
- [ ] OAuth scope and intended role tested
- [ ] Actual remote read tested for full family
- [ ] Actual authorized write tested where applicable
- [ ] Preview and confirmation tested
- [ ] Durable audit receipt checked
- [ ] Hosted execution independently verified
- [ ] Production acceptance proven

### 15. Shipping / tax / store settings
- [ ] Source API identified end-to-end
- [ ] MCP tool implemented/repaired for full family
- [ ] OAuth scope and intended role tested
- [ ] Actual remote read tested for full family
- [ ] Actual authorized write tested where applicable
- [ ] Preview and confirmation tested
- [ ] Durable audit receipt checked
- [ ] Hosted execution independently verified
- [ ] Production acceptance proven

### 16. Store operations, failures and audit logs
- [ ] Source API identified end-to-end
- [ ] MCP tool implemented/repaired for full family
- [ ] OAuth scope and intended role tested
- [ ] Actual remote read tested for full family
- [ ] Actual authorized write tested where applicable
- [ ] Preview and confirmation tested
- [ ] Durable audit receipt checked
- [ ] Hosted execution independently verified
- [ ] Production acceptance proven

## Handoff to Agent 5 and other lanes

- **Agent 1:** reconcile HitPay runtime/settings mode vs sandbox environment; fix captured live money truth/atomic financial snapshot and classify entitlement orders. Never infer captured revenue from all-status orders.
- **Agent 3:** expose reusable, authorized backend services for collection CRUD, GWP campaign operations, stock proposals, imports/media and publication rollback; Agent 4 adapters must not issue unbounded service-role SQL.
- **Agent 5:** converge PR #177 owner ledger, financial/reporting discrepancies, storefront acceptance and coordination; do not mark A08 live-accepted until independent actor/OAuth/write/hosted proof.
- **Agent 4 NEXT:** investigate duplicate connector installation/registered endpoint and server-side invocation logs; prove authorization error taxonomy. Finish local validation, push an isolated review PR if guards pass, keep production untouched until coordinator release. Verify PC-off remote call using a separately authorized cloud client only after hosting is confirmed.

## Security and review policy

No service-role credential output, raw SQL MCP write, protected auth weakening, unapproved inventory overwrite, mass mailing, live HitPay toggle, payment/refund or production publishing. Use private [QA] fixtures only with explicit safe actions, idempotency and cleanup/audit. Each real mutation requires source-of-truth validation and correctly scoped approval.

## Agent 4 scoped implementation verification — 2026-11-23 MYT

- Isolated feature branch `feat/037-agent4-hosted-mcp-20261123`, based on PR #177 head `e651c8c`; untouched dirty original master.
- Added read-only `store_remote_health` and 16-family source-candidate registry; installed in MCP registry with version increment 0.1.1 → 0.1.2. Existing OAuth issuer, JWKS pinning, audience validation and OAuth-client claim remain unchanged.
- Focused `node node_modules/vitest/vitest.mjs run src/test/037-remote-capability-health.test.ts`: **PASS 7/7** (including simulated forbidden role, sensitive data absence, and exact registry registration).
- `node scripts/verify-spec037-owner-ledger.cjs`: **PASS 19 annotations / 16 families**.
- `bun install --frozen-lockfile`: **PASS exit 0**, no package updates requested.
- First Spec Kit prerequisite command selected an unrelated Spec 033 due project default; explicit `SPECIFY_FEATURE_DIRECTORY=.../specs/037-store-commerce-reliability` with `SPECIFY_FEATURE_NO_PERSIST=1` selected **correct Spec037**, not misleadingly marked other spec complete.
- TypeScript, protected release review/guard and PR evidence are separate gates; do not mark them passed until actual receipts exist.
- Existing live `ilwir` read calls remain healthy, duplicate `ilwirsports` Echo fails internally; no proof of the cause or laptop-off autonomy. **No prod writes/secret changes.**
- Full TypeScript: `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` with 8 GB `NODE_OPTIONS` **PASS exit 0** (shared Windows runner ~376 s). Code review `node scripts/review-diff.cjs` PASS **0 blocking / 0 non-blocking** after fetching `origin/main`.

## Actual authenticated remote write and hosted database receipts — 2026-11-23 MYT

- **Authorized QA private product created** through connected `ilwir` `store_create_product_draft`: product ID `b39cfe1b-d2b8-4ff4-96ea-13cf7891a630`, slug `qa-spec037-agent4-remote-20261123-v1`. Created 2026-11-23 12:01:16 UTC, confirmed via `admin_get_product_detail`: draft, `is_active=false`, `catalog_visible=false`, no images, no variants, zero price. No publication/payment/stock writes. QA record remains deliberately private for later controlled variant/rollback tests; do not accidentally publish.
- **Real error reproduced before successful create:** optional caller `trace_id` caused `invalid_product` because `store_create_product_draft` passed transport metadata to the strict product contract. No row existed after rejection; exactly one subsequent call without `trace_id` created the QA record. `mcp_tool_calls` verifies one failed and one successful call. No repeat create attempts.
- **Audit receipt verified:** `store_audit_log` action `insert`, entity `products`, QA id matching above, exact created timestamp. The specialized `list_product_audit_events` reader returned zero because it only reads publishing/restoring audit types; do NOT misreport this as absent create audit. The store audit row has `idempotency_key IS NULL`; caller trace ID is not a durable deduplication key, so user-requested idempotency remains UNPROVEN and needs Agent 3 authority/API contract.
- Merchant feed remained 30 included/3 skipped, unchanged after draft creation.
- **Adapter repair in Agent 4 code:** `src/lib/mcp/product-create-transport.ts` strips only transport `trace_id`, preserves strict unknown merchant-field rejection, and delegates all actual product validation to `parseProductCreateInput`. `store-create-product-draft.ts` uses it. One regression test intentionally failed RED with original behavior, then passed GREEN 3/3 after fix.
- Hosted Lovable cloud DB confirmed enabled (Supabase). PostgreSQL `cron.job_run_details` in previous 24h: `ilwir-publish-due-products`, `ilwir-publish-scheduled-articles`, `process_scheduled_store_publishes` each 288/288 scheduler-success, `refresh-store-best-sellers` 24/24, `ilwir-purge-mcp-confirm-tokens` 1/1. These are SCHEDULER RECEIPTS ONLY, not proof the inner handler published anything or that MCP works with laptop physically off.
- Existing `store_paid_delivery_jobs` has 3 accepted, 8 historical failed (last such record 2026-10-04), 4 suppressed. Existing `support_delivery_jobs` has 49 accepted and 42 suppressed. Persistent tables and retry counters exist, but no claimed import-job dead-letter/cancellation acceptance.
- Source-level health/read-only and safe QA create are partial results; full 16-family production acceptance remains OPEN. No payment provider or real merchant data altered.

## Authenticated write smoke and transport repair — 2026-11-23 MYT

- First `store_create_product_draft` request with `trace_id` failed `invalid_product` because the MCP wrapper passed transport-only metadata to the strict product contract. Verified no product created before retry. Next no-trace request succeeded, producing private `[QA]` id `b39cfe1b-d2b8-4ff4-96ea-13cf7891a630` with `status=draft`, `is_active=false`, `catalog_visible=false`, no images or variants. `admin_get_product_detail` read-back matched. Production `store_audit_log` shows `insert` for that exact entity and `mcp_tool_calls` records one failed and one successful call; list_product_audit_events does not cover the generic creation audit event. Feed counts stayed 30 included / 3 skipped.
- Locally repaired MCP adapter: `parseMcpDraftProductContract` removes only transport `trace_id` before strict `parseProductCreateInput`; it continues rejecting unknown merchant fields. Did not touch underlying Agent 3 product authority. Reproduced RED then GREEN with focused test.
- Three focused suites: `015-mcp-store-tools` 14/14, `037-remote-capability-health` 7/7, `037-mcp-create-draft-transport` 3/3 = **24/24 PASS**.
- Real private-draft write acceptance is **one creation action only**: no variants/media edits, publication, scheduling, stock, provider or PC-off test. Its creation audit row has no idempotency key; duplicate create retry safety is NOT proven. Keep product hidden pending QA-retention/cleanup decision; do not publish.
- Both installed remote tool catalogs enumerate 165 names each; only the `ilwir` namespace returned Echo successfully, duplicate `ilwirsports` returned internal failure. Same names do not prove identical installation identities, OAuth clients or server routes.
- Hosted database has active product/article publish and MCP confirmation-token purge cron jobs. Product/article/store publish each had 288/288 successful SQL scheduler runs in the observed 24h and best-seller refresh 24/24; scheduler status alone does not prove business job success or independent PC-off use. Persisted `store_paid_delivery_jobs` includes historical failed records (8 rows), requiring investigation without exposing customer records.

## Agent 4 continuation — 2026-11-23 23:25–23:40 MYT (local isolated branch only)

**Coordination:** PR #177 remains draft/unmerged. PR #182 stacked on #177 remains draft/unmerged at start of this slice. Other ownership branches are PR #183 Agent 3 catalog/import, PR #184 Agent 1 money, PR #180 Agent 5 analytics, all separate draft sources. This slice does not cherry-pick or alter their business services. Production deployment remains unverified.

**Code added in Agent 4 MCP ownership:**
- `store_remote_product_receipts`: authenticated merchant own-actor/product audit receipt reader, fixed bounded pagination, safe allowlisted before/after fields only; database failure is not silently transformed into success. No unfiltered raw product metadata, contact/bank, token or customer fields.
- `store_remote_import_failures`: authenticated, bounded, sanitized `mcp_tool_calls` failed-import telemetry; merchant staff own-actor only, admin/super_admin may explicitly request all_staff. Does not pretend to include async provider job failures. No raw provider URLs, SQL messages or input JSON.
- `store_collection_drafts`: actual existing React-admin `listCollections` and `upsertCollection` server functions delegated as authoritative services, no direct table mutations; list, preview_create, create_private_draft only. Private draft enforced; HMAC actor/slug/fingerprint-bound 15min preview, single-use confirmation-token redemption; existing slugs cannot be overwritten. It reads the backend's `admin_audit_log` to report `verified:true` only when receipt found, or `verified:false` on failure. No collection publication, product reassignment or media addition via this tool. **Hosted TanStack server-function call acceptance remains UNVERIFIED until deployed.**
- MCP registry `index.ts` preserves existing registration and OAuth issuer/JWKS/client claim, registers three new tools, advertises version `0.1.4`; collection source candidate added to 16-family discovery with `remote_write_verified:false` and `pc_off_execution_verified:false`.

**Focused local tests:** `src/test/037-mcp-remote-receipts-and-import-failures.test.ts` 7/7 PASS: strict actor scoping, bounded pagination, denied roles, sanitized output, all_staff admin-only and read failures. `src/test/037-mcp-collection-drafts.test.ts` 9/9 PASS: role failure, redacted bounded list, private preview, stale/replayed tokens, slug collision, authoritative draft upsert, verified vs missing audit receipt, strict malicious input schema. `src/test/037-remote-capability-health.test.ts` existing 7/7 PASS. Aggregate 23/23 for these suites. Additional repository guard and TypeScript evidence recorded separately once completed.

**Real remote client QA (currently installed old production MCP):**
- `ilwir.store_set_variants` for explicitly nonpublic QA product `b39cfe1b-d2b8-4ff4-96ea-13cf7891a630`: preview with one QA SKU, zero price and zero stock, diff hash `e8f62832ea2ec01a971fe2a7cd665bbcee668edc81d11ab438c4ed860f85b57e`; confirmed `changed:true`, audit ID `715797e4-d121-482e-a169-f6adec53096e`. Product detail and operations health read-back: exactly one QA-only variant, recorded stock=0, reserved=0, product status=draft, is_active=false, catalog_visible=false, no images. Replaying same confirmation returned `changed:false` and SAME audit ID; this is one operation's replay safety proof only, not family-wide concurrent stock adjustment acceptance.
- Repeated current alias Echo probe with identical marker `spec037-a4-20261123-remote-probe-2`: `ilwir` PASS, `ilwirsports` internal ERROR. Cloud `mcp_tool_calls` showed one successful Echo record in the probe window, no corresponding failed alias handler log, making pre-handler connector auth/registration/transport a candidate but NOT a proven root cause. Both namespaces still advertised 165 matching source tool names before new code deployment. DO NOT remove the working connector or claim repair.
- Independent Goldfish/Elephant reviewer: searched installed skill directory names, repository knowledge references and available connector tools; NO distinct callable fresh-context reviewer was identified. No independent review may be claimed.

**Acceptance classification:** Catalog variants: remote preview + authorized QA write + readback + replay receipt PASS on one private zero-stock product. Other 16-family contract stages are not accepted. New three MCP tools are SOURCE-ONLY until after Agent 5 integration and live client/tool discovery. No owner-approved publication or real-charge test attempted. Cloud scheduler history from the earlier evidence proves SQL cron execution, not business-job completion nor laptop-off client acceptance.

## P0 Agent 4 remote order detail repair — 2026-11-23 MYT (source review)

Agent 2 found a real connected sandbox competition order (id `62128b1b-fbcf-4083-9519-fd67af6777f2`) whose `store_get_order` suggested `packed` despite zero merchandise items. Source `storeGetOrder` builds `allowed_next_statuses` from generic order state; its write counterpart independently refuses competition parcel actions using the existing `entitlementOnlyFulfilmentRefusal` helper.

Agent 4 has repaired ONLY the remote MCP order-read projection (`src/lib/mcp/tools/store-get-order.ts`) to call that same authoritative helper after staff authorization. Competition-only/mixed orders expose no store parcel actions. Digital and unclassified orders suppress parcel status suggestions. Only verified all-physical merchandise retains generic parcel recommendations; failed classification returns `order_classification_unavailable` rather than an unsafe success. No source finance calculation or mutation authority was changed.

New `src/test/037-mcp-order-domain-projection.test.ts` **9/9 PASS locally** before the desktop connection became unresponsive, covering entitlement, mixed, physical, digital, missing/unknown, permissions, invalid UUID and upstream-error failures. An unrelated legacy `mcp-full-control-1008.test.ts` suite **21/22** failed deterministically on `host_remove_player` confirmed seat change (separate host code path); do not report it green or assume root cause. Full TypeScript and fresh protected guard for THIS last P0 patch **UNVERIFIED** due the remote machine relay being pending. Source/test were committed directly to the existing draft PR #182 branch through the authorized GitHub connector; this is NOT merged, published or production-accepted.

Agent 1 contract request posted to PR #184 (comment 7106164830). A permanent shared backend `business_domain` / `line_kind` / `permitted_actions` contract remains Agent 1 ownership; the MCP projection is a fail-closed interim adapter. Production read-back on the named sandbox order must be repeated only AFTER Agent 5 integration and deployment. No order, money, shipping or membership write occurred.

**No Goldfish/Elephant fresh-context external reviewer was available** from the connected tools / installed skill catalog; self-review is not independent review. The existing **0/16 fully production-accepted families** status remains unchanged.

## Final Agent 4 authenticated QA observations / CI gate — 2026-11-23 MYT

Additional hosted `ilwir` QA read/write evidence:
- Private product `b39cfe1b-d2b8-4ff4-96ea-13cf7891a630` description preview diff hash `6d2b8ae4429d8f39406a15b36521003b0ed1d2caa1a3838448d878f0bf59615a`, confirmed through `store_update_product_draft` audit `caec84d5-a06a-414e-a851-cc118f98fbb0`; detail read-back shows `status=draft`, `is_active=false`, `catalog_visible=false`, no images, zero-stock one-variant fixture, and QA-only content; identical replay gives `changed:false` and same audit id. This proves one scoped metadata edit/replay only.
- Via `store_manage_promo_code(action=upsert)`, created intentionally inactive QA draft `QA037A4NOTLIVE` (ID `43be31aa-e21e-4f4a-a4bc-2bbec901390f`, percent value 1, max_uses 1, status=draft, used_count=0, never activated). Read-only SQL checked row; `store_audit_log` has MCP action receipt `b0e5139a-858e-449a-aa69-529506e5b89c`. This is NOT a real promo activation or quote-parity test.
- `store_publish_product_with_confirmation` on private QA product returned `publishable:false`, blocker `missing_image`; no publication performed. Invalid stock `-1` was rejected by connected tool schema before handler write. No real charges, refunds, production price/stock edits or mass campaigns.
- `ilwir` Echo still passes, duplicate `ilwirsports` Echo internally fails; exact connector identity/OAuth/transport root cause remains unverified.

**Source-release blocker:** After P0 order projection source/test/direct GitHub commits, 17 GitHub Actions workflows on head `0cc1daab31686b9805b3f9908259e1bfc5791fa5` returned `failure` (including Typecheck, Clean TS + Build, Push gate, Vite Build, MCP + navigation smoke), with workflow jobs showing zero steps and job log URLs returning BlobNotFound/404. The 2–4 second failure timing suggests runner/startup or platform policy may be involved, but CAUSE UNVERIFIED. Separately, the authorized Remote Desktop Commander call for last TypeScript/diff check failed with `Timeout - no response from device` and remote evidence append also timed out. **Never claim P0 final TypeScript/CI or protected guard pass.** All code remains isolated in draft PR #182; no deployment or production code release. The pre-P0 checkpoint `f07d586` had a verified protected-guard pass.

**Independent review:** no genuinely separate Goldfish/Elephant reviewer was available, no independent review receipt. **0/16 merchant families are fully end-to-end production accepted.** Keep every complete-family checkbox open. Agent5 coordinator to reconcile all real receipts against the 19 owner annotations; never substitute these partial tests for entire-store/laptop-off acceptance.

## Agent 4 continuation — 2026-11-24 MYT, preview-authorized promotions

- Recovered branch `feat/037-agent4-hosted-mcp-20261123` by stashing (not discarding) two local edits already separately committed through GitHub, then fast-forwarding to PR #182 head `2712cd4891564793a18808e17f7a94f5362a8986`. Original working tree preserved in stash. The working branch continues stacked on PR #177; Agent 5 remains merge/deployment coordinator.
- Verified remote `ilwir.echo` with a fresh probe, and authenticated campaign draft read; duplicate `ilwirsports.echo` still fails with `The tool failed internally`. No server-side failed Echo handler receipt identified in previous checks. Exact plugin OAuth/registration/transport cause **UNVERIFIED**; preserve `ilwir` connection.
- Focused existing Agent 4 read, collection, variants, product and domain projection suites: **49/49 PASS** at recovered head. Full TS at recovered head: **exit 0**. Rechecked Spec Kit implementation prerequisites with explicit `SPECIFY_FEATURE_DIRECTORY=.../037-store-commerce-reliability`. Source `.claude/skills/spec-implement/SKILL.md`, `mcp-server-patterns/SKILL.md`, `security-review/SKILL.md`, `database-migrations/SKILL.md`, and `testing-reality-checker/SKILL.md` were actually read. Spec requirement checklist: **17 checked / 13 unchecked**, so source scope is not complete; owner explicitly instructed continuation.
- Read-only hosted DB introspection confirms `admin_audit_log` has `actor_id,target_table,target_id`, `store_audit_log` includes `idempotency_key`, and dedicated import-job status table was NOT found by public table-name search. This does not imply imported data has no other status store.
- GitHub Actions current PR heads #182/#183/#184/#180 each show all returned PR-run conclusions `failure`; earlier steps/logs for PR #182 were empty/unavailable. This cross-branch result suggests CI runner/environment issue but **root cause unverified**. Do not bypass CI with a green local test claim.
- **New source-only hardening:** Existing `store_manage_promo_code` now requires admin/super_admin, actor-bound short-lived signed preview token, single-use redemption, and optimistic `updated_at` match for live activation, live edits or pause; `confirm=true` alone is insufficient. Draft creation remains safe and immediate, and editing a published code without explicitly requesting a new published state cannot silently deactivate it. Omitted existing discount values, cap, start/end and notes are preserved; amount denomination conversion remains the original MYR→cents. No checkout quote calculation or Agent 1/3 service changed.
- Related test suites changed in place to prove policy: `src/test/025-store-promo-tool.test.ts` now covers role denial, signed activation, replay/stale protection, double-confirm refusal, per-code concurrency, draft vs published behavior, exact money units, date validity and audit failure. Legacy source-assertion in `mcp-premium-017.test.ts` was updated to require strong token checks. **Do not count new source as deployed or real remote write-accepted until Agent5 integrated.**
- Existing live QA private product/variant/description/draft promo receipts remain the only authenticated write fixtures. **No new live promo activation, email delivery, payment, refund, stock override or product publication performed.**

## Agent 4 OAuth metadata and promo safety follow-up — 2026-11-24 MYT

- Live unauthenticated `POST https://ilwirsports.app/mcp` returned HTTP **401** with `WWW-Authenticate: Bearer ... resource_metadata="https://ilwirsports.app/.well-known/oauth-protected-resource"`. The advertised root metadata returned HTTP **200**, `resource=https://ilwirsports.app/mcp`, and issuer `https://mvsmlwgemeyhdeaecimf.supabase.co/auth/v1`. Path-suffixed alternative `/.well-known/oauth-protected-resource/mcp` returned 404; MCP 2026 spec explicitly permits root metadata when the WWW-Authenticate header correctly points there. It is **not evidence of the alias failure root cause**. Source OAuth JWKS, client binding and audience remain unchanged.
- Production root PRM did not advertise `scopes_supported`. MCP SDK `ToolContext.getScopes()` exists, confirmed from installed `@lovable.dev/mcp-js` types. The source-only `store_remote_health` now includes a sanitized list of actually verified scopes (when present), and explicitly says `ROLE_ONLY_CURRENTLY; PER_FAMILY_SCOPE_CONTRACT_NOT_PROVEN`. Do NOT impose unissued scopes and break the working `ilwir` connection. OAuth permission isolation for all 16 families is still open.
- Existing checked-in `.lovable/mcp/manifest.json` describes previously deployed **165** tools and version **0.1.1** while the new source registry is **0.1.4**. The preflight regression `036-r229-mcp-oauth-readiness.test.ts` now treats 165 as a minimum and checks source registration of new Agent4 tools, so a legitimate post-build manifest refresh does not produce a false test failure. Generated manifest verification remains a separate deployed build gate.
- Promo tool now enforces signed actor/target/snapshot-bound one-use confirmation for activation and pause; no implicit deactivation or zeroing of existing value/caps. New focused tests (including effective existing start/end dates) are green. `025-store-promo-tool.test.ts`: 16/16, `037-remote-capability-health.test.ts`: 8/8, `036-r229-mcp-oauth-readiness.test.ts`: 5/5. The ten related earlier MCP suites were 97/97 before the latest additive scope/manifest test; do not conflate tests with live acceptance.
- The protected guard reported exact `PRE-PUSH GUARD: OK`, `tsc --noEmit` and guard tests PASS for the staged promo change (duration ~220 s); final additive scope/manifest-only edits will be included in the next complete guard run. Local production Vite build was deliberately not attempted under AGENTS.md.
- Cross-branch CI diagnostic: latest PR182/183/184/180 workflow runs are all reporting failures, including unrelated agents, with previously empty job steps and inaccessible logs. This suggests a common CI execution condition, but the cause is **unverified**; no CI bypass or green production claim.
- No live promo activation, email sends, campaign audience changes, order status changes or product publication made. The previously verified QA records remain draft/private. **0/16 families fully production-accepted.**
