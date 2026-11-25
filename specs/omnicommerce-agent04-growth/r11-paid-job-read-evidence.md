# Agent04 D20 paid-delivery job reader

Status: implementation and focused validation complete; final exact-pin independent review, central registration, integrated guards and deployed acceptance remain separate gates. This bounded package extends D20-store_get_background_jobs for the existing paid_delivery family. It does not close the entire D20 job-family scope or establish production acceptance.

## Authority and scope

The package is isolated in `D:/app/ilwir-omnicommerce-agent04-paid-job-read-r11`, branch `feat/omnicommerce-04-paid-job-read-r11`, based on independently reviewed observation-truth commit `4f6f1c35c34877d35c3504ab2d420a9116b865af`. That original tree remains clean. Parent Agent04 explicitly transferred only the additive automation-route import/render and the corresponding existing UI-test mock/preserved-panel assertion after confirming D20 integration.

The actual durable source is `store_paid_delivery_jobs`, defined by `supabase/migrations/20260927100000_store_paid_delivery_outbox.sql` and written through `src/lib/store-paid-delivery.server.ts`. The existing outbox includes merchant_email and buyer_receipt jobs and recorded queued, sending, accepted, suppressed and failed statuses. The new read does not invoke the claim RPC, worker, retry, provider, schedule or mutation path. No migration, flag, dependency installation or generated database-type edit is part of this package.

The existing integration-diagnostics service covers provider configuration rather than this ledger. Existing per-order admin reads have a different staff contract and are not reused to broaden access. Webhook observations remain a separate source and are never substituted for durable jobs. Other workflow, article, support, season and media job families retain their actual authorities and are explicitly outside this response.

## Implemented behavior

`src/lib/store/background-jobs.ts` defines strict family/input, persisted-row and redacted-result contracts. Raw diagnostic text is reduced to a presence boolean; recipient, order and lease identifiers are omitted. Each row exposes the job UUID, allowed kind, recorded status, attempts, persisted creation/next-attempt/lease-expiry timestamps and the observed lease-expiry classification. The lease comparison preserves PostgreSQL microseconds. A record with sending status remains recorded sending even after the lease expires. Created-at is not presented as the status-transition time. Recorded provider acceptance is not inbox-delivery proof.

`src/lib/store/background-jobs.server.ts` reads through the privileged source only after the actual `assertAdmin` authority rechecks the actor's current admin/super_admin role. Authorization is repeated for every page. It selects only the required columns, orders by created_at DESC then id DESC, and requests limit+1 rows (default25, maximum100+sentinel). The existing validated opaque audit cursor preserves timestamp precision and the UUID tie-breaker. Invalid cursors, unsupported families and client-supplied actor scope fail closed. Explicit empty arrays remain distinct from a failed, null, malformed, duplicate or overlong result.

`src/lib/store-background-jobs.functions.ts` is an authenticated GET wrapper that derives the actor from middleware context. `src/lib/mcp/tools/store-get-background-jobs.ts` defines the one canonical name, uses the existing `requireAdmin` guard and delegates to the same service. Its annotations are readOnly=true, destructive=false, idempotent=true and openWorld=false. It returns safe error codes and no provider/database diagnostics. Agent01 retains central registration, policy, discovery and manifest ownership; the adapter is not yet discoverable merely because its source file exists.

`src/components/admin/StoreBackgroundJobsPanel.tsx` is connected additively to the existing automation page. It displays bounded paid-order message records, Malaysia time and explicit persisted-versus-observed evidence. Identity resolution gates mounting. Actor-keyed mounting plus a fresh mounted query scope prevents late A/B/A responses from appearing in a subsequent session. Each page rechecks the server authority, logout unmounts private content, and pending/failed refreshes hide stale rows and counts. Previous, next, latest and refresh actions perform reads only. Existing webhook, workflow and free-product behavior is preserved.

## Independent preparation finding and correction

The independent reviewer inspected the installed Zod implementation and found `.datetime({offset:true})` accepts syntactically shaped but invalid offsets such as `+99:99`. A malformed timestamp with no lease could therefore reach UI date formatting. The shared timestamp refinement now also requires a finite `Date.parse` result. The regression suite includes an invalid raw row, invalid emitted checked_at/created_at/next_attempt_at/lease timestamps and an actual service read with an invalid offset and null lease. The reviewer read back the correction and found it adequate at preparation level. These regressions passed in the actual green-02 run; final immutable-pin review remains required.

A second source check confirmed the shared role authority safely denies returned query errors but does not catch a thrown role transport. The new service now catches failures only around its call to that existing authority and returns the existing safe `Admin access required` error. It does not alter the shared role checker or permit a ledger read after uncertainty. A focused regression injects a thrown private role-transport diagnostic and asserts safe denial before any job-table query. The independent reviewer read back this local correction too.

## Actual focused verification

- Existing installed environment and happy-dom are preserved. The new panel suite uses real React Query and real rendering; the service suite uses the actual admin-role authority with a database boundary double.
- The MCP adapter suite uses the actual installed `@lovable.dev/mcp-js` defineTool (0.20.0), with only the authorization/service boundaries doubled. This verifies definition and handler behavior; native registration, JSON-schema conversion, tools/list and tools/call remain separate Agent01 acceptance gates.
- Executed focused runner: `R11-paid-job-read-check.cjs green green-02`; source helper: `R11-paid-job-read-source-check.cjs`. The runner checks fixed HEAD, obtains an atomic exclusive lease after an actual process census, uses sequential bounded-memory children and waits for terminal child closure plus an empty census before release. No child full compiler, full guard or local production build is requested.
- Twelve source/test files are owned. The route helper removes only the exact authorized additions and compares the remainder to the reviewed base. Existing route lint findings are fingerprinted against that base; no added finding is allowed. Other owned files require strict scoped lint and formatting.
- Five executed suites: paid-job contract, actual reader, MCP adapter, actual UI and the affected prior observation UI suite. The raw report records 67 passed assertions, zero failures, pending or todo.

The first attempted label, green-01, stopped in preflight before lease acquisition, formatting or any test. Its actual census found a foreign inventory/MCP Vitest process and child after the preceding heading check had genuinely released. Desktop process5872 returned the uncaught-refusal terminal result; the tool exposed no separate exit-code field, so the receipt makes no numeric-exit claim. Exact process commands and start times are preserved in `R11-paid-job-read-green-01-preflight-refusal.json` on the bus. Subsequent owner changes were inspected without terminating or discarding anyone else's process or lease. The successful green-02 result below follows that preserved preflight refusal; no earlier outcome was overwritten.

## Native acceptance still required

Agent01 must register the reviewed adapter exactly once in the existing index and explicit policy table, keep it admin-only in discovery, and exercise the real registered tools/list and tools/call paths. The full contract is recorded in `R11-AGENT04-PAID-JOB-REGISTRY-HANDOFF.md` on the established bus. No speculative registry edit is included here.

Agent05 must inspect representative native query plans and timing for the created_at/id history order. The existing outbox migration's partial queue index is on next_attempt_at/id for queued/sending; no matching history index was found in reviewed migration references. A compatible read index is a separate coordinated migration decision if measured plans warrant it. This source package makes no production performance claim.

After the exact integrated candidate passes required gates and Agent05 publishes it, signed-in acceptance must verify current admin/super_admin reads, unauthorized and demoted-user denial, bounded pagination with timestamp ties, unknown/unavailable versus empty evidence, accurate stored status and lease wording, private-field redaction, and preservation of existing panels. Source push, source import, HTTP200 and cron success do not independently prove those journeys. No live-money action or customer message is needed to validate this read-only package.

## Release handoff

The eventual exact commit and independent verdict are recorded on the shared bus after normal commit, avoiding a self-referential commit hash in this file. Validated source hashes, the focused receipt and test totals below bind the tested candidate. Scoped review-diff and final git checks are recorded alongside this evidence. Agent01 registration remains an explicit dependency. Parent Agent04 owns integration and the combined compiler/guard. Agent05 remains the sole main-promotion, production migration, schedule-activation and Lovable publication coordinator. Owner action: none.

## Terminal result and exact source binding

Green-02 ran on the actual Windows worktree under lease `7efcde75-3682-4fc0-a45a-317d39eaa8f5`, wrapper37248 / Desktop24668. The formatter, strict scoped ESLint, route-baseline lint/ownership proof, formatting check and focused Vitest each exited0. The focused child31616 closed at2026-11-25T07:32:05.437Z. The runner verified an empty process census and released its own lease at2026-11-25T07:32:06.202Z; the Desktop process returned exit0 after20.71seconds. No new tests or source edits followed that result.

Receipt: `green-02-receipt.json`, SHA256 `28dee1b00c9c4e48b01281cefc962417eb8e056b61adb3a83a92b4a8b623a1c8`. The raw JSON report, per-label route-lint comparison, exact additive-wiring proof and source hashes are retained under `evidence/r11-paid-job-read/`. Every raw step log is retained byte-for-byte in a `.txt.gz` artifact, with original path, raw and stored SHA256s in `green-02-validation-summary.json`. This preserves existing ignore/whitespace rules and keeps failed/preflight evidence intact.

| Focused test file | Passed assertions |
| --- | ---: |
| `src/test/omnicommerce-paid-job-contract.test.ts` | 26 |
| `src/test/omnicommerce-paid-job-mcp.test.ts` | 8 |
| `src/test/omnicommerce-paid-job-reader.test.ts` | 16 |
| `src/test/omnicommerce-paid-job-ui.test.tsx` | 9 |
| `src/test/omnicommerce-webhook-observation-ui.test.tsx` | 8 |

The route retains three existing lint findings versus three at the reviewed base, with zero additions. All other owned source/test files passed strict scoped lint. Stripping only the exact approved import/render and mock/presence additions reproduces both original reviewed files byte-for-byte after newline normalization. No unrelated observation, workflow, free-product or store authority was edited.

| Validated file | SHA256 |
| --- | --- |
| `src/components/admin/StoreBackgroundJobsPanel.tsx` | `ea5aedb0efd0d44bbbdfddbb4af7fd77521a582b271cdc0beae4dd5ed9146be7` |
| `src/lib/mcp/tools/store-get-background-jobs.ts` | `63bcf21f68bd63b1f9420ee172287405c5ccebbedbaf74de4ea02e88340a2805` |
| `src/lib/store/background-jobs.server.ts` | `3af67cd88269b197b717b1f568241a3a5735de2d01b8979da1659c434ba018f9` |
| `src/lib/store/background-jobs.ts` | `80e4b1457c5e7087a8f710ee3ca6c9deb493964d320a1aafcb5c77cf9bc4c2e9` |
| `src/lib/store-background-jobs.functions.ts` | `1a5acd41f685864d310443093f174ad68c5fb2635eb9a4ce46dfe3df5756ca72` |
| `src/test/fixtures/paid-job-read.ts` | `12d644a7124378208f244499f9853dc0764e27ce33d6aeebc4436748899ed5ba` |
| `src/test/omnicommerce-paid-job-contract.test.ts` | `c8b794a204bb8793774b68f31a7601303e9277a88145ef467ee6491240d0eb45` |
| `src/test/omnicommerce-paid-job-mcp.test.ts` | `41e790499f93f768085387bec5d610e8c79b728f70c1992be2ece64ee7863ee9` |
| `src/test/omnicommerce-paid-job-reader.test.ts` | `e7babb32f8e2f2c198960d4e0c5762a217da4796811096170310d02daf0e2a08` |
| `src/test/omnicommerce-paid-job-ui.test.tsx` | `eb420690b58e27abeaab196f701cb5d4c641c04f029dbe0d98db013d7df477d8` |
| `src/routes/admin.store.automation.tsx` | `1b680542b1cd58e9296d4c4ac48b6a4dea805ba4f6c49da8aa1ebb8166e29b43` |
| `src/test/omnicommerce-webhook-observation-ui.test.tsx` | `b5c2c561b48d016ce6869aed9b96a2957a658610900072f054fd52875e884f66` |

## Applied instructions and remaining gates

| Instructions | Applied work | Limit |
| --- | --- | --- |
| WorkBuddy and actual API Testing Expert specialist | Actual service/role boundary tests, malformed/unavailable data, cursor and UI lifecycle regressions | No broad endpoint coverage, load test or production performance percentage claimed |
| Repository AGENTS, HANDOFF and canonical D20 requirements | Isolated worktree, precise owned additions, preserved parent pin, explicit central registry handoff | Complete D20 job-family and deployment acceptance remain open |
| Independent source preparation review | Corrected invalid-offset validation and thrown role-transport redaction; checked actual schema/writer and SDK definition | Final approval requires the immutable tested commit |

- DID: implemented a truthful bounded paid-delivery reader, shared UI/MCP service, safe projection, current-role rechecks and actor-isolated admin pagination.
- EVIDENCE: 67/67 actual assertions, all five focused steps exit0, exact source hashes, retained raw receipts and explicit child-completion release.
- FAILED: green01 was a preflight refusal with zero tests and zero acquired lease; the tool supplied no numeric exit-code field. No failing functional check was hidden or weakened.
- BLOCKED: Agent01 central registration/native MCP acceptance; Agent05 representative native query-plan/timing and deployed journeys.
- NOT DONE: final immutable-pin review, parent integrated compiler/full guard, central registration, production publication and signed-in live acceptance. No SQL, provider, customer-campaign, financial or scheduling mutation occurred.
- NEXT: normal reviewed-candidate commit, actual independent pin review, then coordinated parent/Agent01 integration and Agent05 release acceptance. Owner action: none.
