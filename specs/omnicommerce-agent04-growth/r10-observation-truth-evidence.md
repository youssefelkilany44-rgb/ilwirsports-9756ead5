# Agent04 R10 D20 webhook observation truth

## Outcome and boundary

This source package repairs the concrete observation-truth defect shared by the existing automation reader, its screen and the corresponding store-health checks. A valid secondary-salt informational record was being counted as a failed provider delivery/job because the generic mapper treated any nonempty error column as failure.

Requirements: D20-store_get_webhook_deliveries and the observation/job distinction relevant to D20-store_get_background_jobs. This bounded correction does not claim the separate background-jobs tool or the whole D20 family is complete. It adds no registry alias, queue, worker, replay, writer or database authority.

Base: 0d5aa369ac6d15e5bafba8e19860ccc7e4846f90. Branch: feat/omnicommerce-04-observation-truth-r10. Worktree: D:/app/ilwir-omnicommerce-agent04-observation-truth-r10. Worktree creation PID 38348 completed once; existing frozen parent node_modules junction was reused without installation or dependency changes. Workflow 36d2b048 and producer eb27c302 remained frozen throughout this slice.

Owned implementation is src/lib/automation-jobs.ts; only getAutomationJobs and the explicitly parent-authorized webhook/automation block inside getStoreHealth in src/lib/store-admin.functions.ts; and corresponding status/count/copy in src/routes/admin.store.automation.tsx. The actual health export is getStoreHealth. All other health authorities, financial reconciliation, webhook writers, and workflow/journey panels are preserved. Evidence includes an exact comparison of source outside the two authorized large-file regions.

## Source facts and domain contract

The existing HitPay route records signature_valid=true, HTTP 200 and a signature_verified_with_secondary_salt informational marker when a verified request uses a secondary configured salt. The same route writes internal step_failed records with signature_valid=true and HTTP 200. The separate payment-audit helper also writes synthetic commerce observations with those fields. These are actual source writers, not proof that every historical row came from a verified external request.

Agent01's frozen b40c63eb06ecd5aca7862ecc8025a40fe63cc031 canonical store-get-webhook-deliveries.ts was read as the parity authority. It identifies source=webhook_events, direction=inbound_and_internal_observations and origin=unverified, and explicitly forbids inferring capture or fulfilment from the mixed ledger. No central registry or Agent01 handler was edited. The UI retains its existing Store-view permission boundary; it does not claim that this is the same role set as the separate admin-only MCP tool.

The mapper now returns observed, failed or unknown for observation evidence. Unsupported job-state claims succeeded, queued, running and retrying are removed from this projection and its summary. Existing helper names remain for the current callers. The intentional response change must ship with both updated consumers in this commit.

| Recorded evidence | Projection | Limit |
| --- | --- | --- |
| Exact secondary-salt informational marker, HitPay label, recorded valid signature and 2xx | observed / secondary_signature_note | Informational status fields; origin and execution remain unverified. |
| Recorded invalid signature | failed / invalid_signature | A recorded negative signal; no assertion that an order was unchanged. |
| Valid-range HTTP 4xx or HTTP 5xx | failed / http_error | Preserves the recorded HTTP failure without inventing a retry or terminal job state. |
| Existing HitPay step_failed diagnostic format | failed / internal_failure_note | A recorded internal-step failure; overall job outcome remains unverified. |
| Other diagnostic text | unknown / diagnostic_note | Text presence alone is not proof of failure; raw notes are not exposed. |
| Recorded valid signature and 2xx without a diagnostic | observed / recorded_status | Recorded fields do not establish wire response, delivery, payment or job completion. |
| Missing verification/status, intermediate HTTP or invalid HTTP range | unknown / incomplete | No queue, progress, scheduled retry or success inferred from age or event names. |

Failure predicates run before the informational marker check. The marker is anchored to the complete known format, so a longer error beginning with the same prefix is not silently treated as informational. Arbitrary provider/event/diagnostic strings are redacted; signature and normalized HTTP fields remain explicit. Every row carries origin=unverified.

getAutomationJobs reads the latest 100 observation rows plus one coverage sentinel, ordered by created_at and id descending. It returns a summary of those rows and explicit source, direction, origin, scope, limit, has_more and checked_at fields. It does not return a global number of jobs or deduplicate observations into deliveries. The server validates the result shape, IDs, timestamps, duplicate rows and page ceiling. Explicit [] is empty; null, malformed, unavailable or thrown transport results are not converted into a quiet shop. Query failures use safe error codes.

The matching getStoreHealth block uses a bounded 200-row last-24-hour sample plus one coverage sentinel. Recorded negatives remain fail signals; even an all-positive signature/HTTP sample remains unknown because it lacks trusted provenance. It no longer claims that orders were not moved or that these rows prove completed deliveries. Other health checks and payment reconciliation remain untouched.

The automation screen says Webhook observations, labels status facts and recorded failures, exposes unverified origin and sampled-row scope, and renders recorded times in MYT. A failed refresh suppresses stale success rows/counts. Empty/loading/restricted/failed states remain distinct, and both existing workflow and free-product journey panels remain present.

## Verification and exact artifacts

Final actual Windows run: **77/77 tests passed in five suites**, zero failed, pending or todo. Vitest 3.2.7 reported 9.07 seconds. The green-04 wrapper used sequential Node children with NODE_OPTIONS=--max-old-space-size=512, one Vitest worker and --no-file-parallelism. The UI suite explicitly uses the existing happy-dom environment.

| Focused suite | Passed |
| --- | ---: |
| `src/test/automation-jobs-age.test.ts` | 7 |
| `src/test/automation-jobs.test.ts` | 12 |
| `src/test/omnicommerce-webhook-observation-reader.test.ts` | 14 |
| `src/test/omnicommerce-webhook-observation-truth.test.ts` | 36 |
| `src/test/omnicommerce-webhook-observation-ui.test.tsx` | 8 |

Actual commands are retained in green-04-receipt.json. They ran the scoped Prettier helper, ESLint on the mapper and five tests, baseline-aware ESLint on the two larger consumers, a final formatting check and the five-suite Vitest command. All five steps exited 0. The server file retained 124 existing findings versus 128 at base; the route retained three versus four. Both had zero newly added findings. Source outside the two owned server regions was byte-preserved after newline normalization; the final comparison needed no unchanged-region exception.

The atomic lease was 3e4082da-2029-44e0-bad8-16c8323ebf9d. Wrapper PID 4564 / Desktop Commander PID 33012 began at 2026-11-25T06:48:19.201Z (14:48 MYT). Focused child PID 37736 closed with exit 0 at 06:48:47.615Z. The runner's actual process census confirmed no remaining validation children and released its own lease at 06:48:48.323Z. A separate fresh census, Desktop Commander PID 35308, also found no lease and no matching validation process. The article child received the explicit slot handoff only after those receipts.

The original-source red-01 run reproduced the secondary-salt defect: one expected failure, 35 skipped. Green-01 passed formatting and strict lint but stopped at scoped lint before functional tests; its raw receipt and report remain preserved. Green-02 is UNVERIFIED: its original tool call ended in a transport timeout, and resumption found no receipt, tests, logs or old process. No result is fabricated from that absence. Green-03 refused a foreign Vitest that appeared between a clear census and acquisition; it acquired no lease and ran no check. Its exit 1 preflight is preserved separately. Green-04 is the successful execution, with all earlier evidence retained.

Consumer discovery inventoried 4,541 src TypeScript/TSX files and parsed 44 relevant module files. It retained 96 named-reference positive controls, 95 imported-alias occurrences, the raw module/import/property results and inspected the unrelated collection-authority dynamic import. No old summary.queued/running/retrying/succeeded use was found in that bounded scan. Full detail: consumer-audit-analysis.md and consumer-audit-resume.json. This source discovery is not a compiler or an external-consumer acceptance claim.

Raw test reports, labelled lint comparisons, original run logs, recovery/refusal records and exact runner snapshots are retained under evidence/r10-observation-truth/. green-04-validation-summary.json binds the final source hashes, successful terminal receipts, test counts and retained artifact checksums. The scoped repository review-diff result and final git checks are recorded alongside the committed package; the scanner is not an independent review.


The checks execute the actual mapper, server-function handlers and rendered route. Role/database/query/network boundaries are isolated test doubles. The unrelated store-health network probe is stubbed; no provider request, payment, SQL write, customer message or real retry occurs. DOM tests are unit/happy-dom evidence, not deployed-browser or 375px live acceptance. No full TypeScript, full guard, build or native database claim is made by this child. WorkBuddy was applied through the actual specialist instructions; the runtime kept the installed happy-dom environment and reused existing dependencies.

### Validated source SHA-256

These are the exact bytes validated by green-04 and rechecked before evidence finalization. The consumer scan preceded the final formatter; only formatting changed subsequently in the two consumer files. The final review must use the committed pin and these hashes, rather than the earlier prepared archive.

| File | SHA-256 |
| --- | --- |
| `src/lib/automation-jobs.ts` | `ee1fc4109a2a10cd0f61976f49d6473ed478be75982c0b18dc8c5b2cdc9b480e` |
| `src/lib/store-admin.functions.ts` | `0daeb813c503499561b959a8d3a6236782a2eb4a62c39c818eb59a1c0fddee39` |
| `src/routes/admin.store.automation.tsx` | `d016dac0b5bf967137fb51b9ef4d2f6f0471178fe38afc24e78a0d95cf240856` |
| `src/test/automation-jobs.test.ts` | `401b434820208b28e0d699faa39373d879544a9fc279dd9ec8379534f5bf4fe2` |
| `src/test/automation-jobs-age.test.ts` | `fa836bbc8dd160e972117bc7560b06a6b978df61a469294c44332fd4fbf5543f` |
| `src/test/omnicommerce-webhook-observation-truth.test.ts` | `288f9effec5db768133b23255c09a15356451b133ccae8a6e2eac1c1dbef1c14` |
| `src/test/omnicommerce-webhook-observation-reader.test.ts` | `68834ccd5f897818ad8e56bb22f94751f2083b239ae10cb179a06e1a973e098c` |
| `src/test/omnicommerce-webhook-observation-ui.test.tsx` | `4546d2cd9d97ae4bdbcc011b2c115d401b25bfe8f532bdd5dff389783e8676e5` |


## Skills table

| Source | Actual use | What it changed |
| --- | --- | --- |
| WorkBuddy API Testing Expert, C:/Users/joo/.claude/skills/wb-expert-api-testing-expert/SKILL.md | Read the actual 346-line specialist instructions. | Added actual reader, role denial, malformed/unavailable response, coverage and UI-state checks. No performance/load-testing or broad endpoint-coverage percentage is claimed. |
| Repository AGENTS.md, relevant HANDOFF and authoritative D20 requirement entries | Re-read actual AGENTS.md, the relevant latest HANDOFF blocks and canonical D20 requirement entries on resumption; exact ownership extension is claimed on the bus. | Kept the change within the existing read authority, preserved unrelated writes and retained separate source/test/review/deployment evidence. |
| Actual HitPay/audit writers and Agent01 canonical read contract | Inspected source, explicit field projection and mixed-ledger provenance. | Removed success/job inference and preserved informational versus negative versus unknown evidence. |

## DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT

- DID: corrected secondary-salt classification, mixed-ledger provenance, bounded read/health summaries and screen wording; redacted arbitrary diagnostic text and preserved genuine recorded negative signals.
- EVIDENCE: exact original-source red reproduction and final scoped functional/format/lint evidence are listed above and retained with source hashes. No test or assertion was removed to make the old false success/failure contract pass.
- FAILED: the original-source red regression intentionally fails. Preliminary validation interruptions and any actual failing checks are preserved rather than overwritten.
- BLOCKED: target deployment and final integrated guard are external to this child. No new migration, activation flag or provider credential is required for this read-only source correction.
- NOT DONE: independent final review, root integration/full guard, Agent05 release and signed-in deployed acceptance; separate durable background-job authority/tool completion. No production SQL, provider send, financial change, push, deployment or full build occurred.
- NEXT: root reviews and integrates the complete paired reader/mapper/UI package; Agent01 keeps canonical tool parity without a new alias; Agent05 verifies target source, authenticated denial, informational/failure/unknown rows and accurate sampled counts after release. Do not treat this evidence as permission to replay a webhook or run a job.
- Self-assessment: 8/10 for bounded implementation and focused evidence only; independent, integrated and deployed acceptance remain separate and are not inferred from local tests.
