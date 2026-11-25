# Agent04 R10 workflow command recovery evidence

## Result and scope

This package repairs D19-store_retry_workflow / L385 command recovery under the existing workflow FR-002 and FR-003 contract. The registered store_manage_workflow handler can recover a committed create, edit or other supported command after its response was lost. Recovery reads the original actor/request receipt before attempting nonce redemption and reports mode=reconciled. It does not enqueue another command, infer current execution from a historical receipt, or automatically retry an unknown mutation.

Source base: 6f300ca2b9a4d7f3d84dd489c452c120c9454a13. Isolated branch: feat/omnicommerce-04-workflow-recovery-r10. Worktree: D:/app/ilwir-omnicommerce-agent04-workflow-recovery-r10. Frozen dependencies use the existing read-only node_modules junction. No dependency installation or configuration change was made.

Owned implementation: src/lib/omni-workflow-policy.ts and src/lib/mcp/tools/store-manage-workflow.ts. Owned tests: src/test/omnicommerce-workflow-recovery.test.ts and the explicitly authorized realistic-receipt correction in src/test/omnicommerce-workflow-mcp.test.ts. There are no SQL, worker, central registry, UI, finance, reward-authority, provider, flag or deployment changes.

## Existing authority and binding

The unchanged omni_workflow_control RPC already stores a transactionally committed command and its result by actor and request_id. Its receipt operation returns state, request_id, operation and the original receipt. It does not return the stored command body and does not take the mutation advisory lock. The mutation operation independently compares its stored body on replay. This package uses only the existing receipt operation for recovery.

Before any receipt read, the handler requires the current admin guard and verifies the existing token MAC against actor, tool and request_id, followed by the exact command fingerprint. A valid expired capability may read a matching stored receipt; it cannot begin a new write. A fresh mutation must still pass existing live-token redemption and a second expiry check after awaited nonce persistence.

The typed result validator requires the known result shape and validates every supplied command input represented by the outcome: create/edit configuration and action order, exact workflow/run/product identifiers, version transitions, requested state, retry/test identity, and exact execution-budget values. The returned projection excludes unrelated private fields. The outer stored envelope must match request_id and operation. This is semantic binding of the existing stored result to the signed command; it is not a claim that the RPC exposes a stored-body hash.

Missing receipts, malformed envelopes/results, transport failures and command conflicts remain separate outcomes. A spent nonce or a lost mutation response permits one bounded receipt lookup. A still absent or unavailable outcome is not reported as success and does not trigger another mutation. The caller retains the same command, request_id and token for later recovery.

The existing workflow_command response envelope is retained, with operation and mode=confirmed|reconciled added. Its note explicitly distinguishes the historical saved result from current workflow execution. The existing registered tool name, input schema and central registry are unchanged. Use store_list_workflow_runs for current execution.

## Reproduction and verification

All Windows checks used an atomic absent-lease acquisition after checking the exact worktree HEAD and process inventory. The wrapper removed only its own lease UUID. NODE_OPTIONS=--max-old-space-size=512, one Vitest worker, and no file parallelism were used. No heavy full guard, full TypeScript build, application build or native database run was performed for this package.

| Stage | Actual source and result | UTC evidence |
| --- | --- | --- |
| Original-handler red | Actual base 6f300ca2 handler. A lost committed create response followed by the same spent token failed to recover its original receipt. The assertion expected mode=reconciled and received no result. 1 expected failing regression, 49 skipped; exit 1. | Started 2026-11-25T02:04:35.855Z; test PID 42056; lease 77a36e4d-c409-4ebf-86e4-e0697b441f3e; released 02:04:40.302Z. |
| Full green | 55/55 passed: 51 new handler/receipt cases and all 4 existing workflow MCP cases. Four-file scoped ESLint and Prettier check passed. | Started 2026-11-25T02:06:08.010Z; test PID 43996; lease 8af18d8d-030c-46e1-bf93-70e9b5431896; released 02:06:15.834Z. |
| Final malformed-input subset | A test-data correction makes the empty-array case pass an actual array rather than Vitest interpreting it as zero arguments. No implementation change. All 5 selected malformed cases passed, 46 skipped; scoped one-file lint and formatting passed. | Started 2026-11-25T02:08:12.722Z; test PID 51220; lease 7abfa7b1-c5bc-48da-8e2b-b6df44a38f55; released 02:08:19.165Z. |

The final full suite was not rerun after the test-only malformed-input table correction. The evidence is the full 55-test green run plus the final five-case subset; implementation hashes are unchanged between those stages.

Full-green command:

```text
node node_modules/vitest/vitest.mjs run src/test/omnicommerce-workflow-recovery.test.ts src/test/omnicommerce-workflow-mcp.test.ts --maxWorkers=1 --minWorkers=1 --no-file-parallelism --reporter=default --reporter=json --outputFile=specs/omnicommerce-agent04-growth/evidence/r10-workflow-recovery/green-tests.json
```

The red run selected the lost-create recovery regression against the original handler. The last subset selected the five "refuses malformed" cases. Exact commands, process IDs, timestamps, before/after hashes, formatter/linter results and lease releases are retained in the corresponding receipt JSON files.

Coverage includes lost committed create/edit responses, thrown transport loss, historical receipts after later changes, fresh writes and duplicate/concurrent calls, nonce races, absent/in-flight outcomes, actor/request/payload/signature binding, current admin denial, missing signing authority, expired recorded/unrecorded cases, expiry during both awaited receipt reads and nonce persistence, all nine operation result contracts, malformed/unavailable/conflicting receipts, private-field projection and untrusted successful mutation responses. The actual handler, signing/envelope helpers, nonce redemption code and validators run in these tests; role and backend I/O are isolated stateful doubles. These tests do not establish native database concurrency or deployed-provider acceptance.

## Pinned file hashes

| File | SHA-256 |
| --- | --- |
| src/lib/omni-workflow-policy.ts | abfd88fd678bf4fd08d86446ba91b0df3442be246d1613806aef2f9b0cf980ca |
| src/lib/mcp/tools/store-manage-workflow.ts | d2974c6992778e7b8a9562bacb38bfd765ca170a881f739f6e1d7317cdae1149 |
| src/test/omnicommerce-workflow-mcp.test.ts | 56035ee58b00a5683fa518c79592871712e06ff3672a390a55e364c2f09ff25f |
| src/test/omnicommerce-workflow-recovery.test.ts | 32a7206119088c301a37903c82818fbd2dbaa24e1ecb082ddb75e4630470f313 |
| Unchanged src/lib/mcp/tools/_confirm-token.ts | a882d6331acf255579db634425cd5835cc64216ff3952193369a823b6fcd7f3b |
| Unchanged supabase/migrations/20261124183050_omnicommerce_workflows.sql | 0099a5ebe4485faae6ed4d38acdc37f4728ae3ac44e636c64fb392cfaf29d63a |

The evidence/r10-workflow-recovery directory retains red/green/final-subset test JSON, execution receipts, compressed exact raw focused logs and readable text copies with terminal color escapes and line-end whitespace removed. source-manifest.json includes their hashes and the exact tested dependency/source identities.

## Skills and working instructions

| Instruction source | Actual use | Limit |
| --- | --- | --- |
| Repository AGENTS.md, scoped spec.md/plan.md and existing handoff | Read before implementation; preserved ownership boundaries, command dedupe and signed admin command requirements. | No shared HANDOFF or 778-line requirement-ledger rewrite; this scoped document is the child handoff. |
| WorkBuddy Security Engineer, C:/Users/joo/.claude/skills/wb-expert-security-engineer/SKILL.md | Read the actual specialist instructions; applied strict actor/request/payload binding, fail-closed receipt validation, bounded recovery and expiry checks after an awaited authority operation. | No invented specialist execution, external audit or formal SpecKit command is claimed. |
| Existing workflow/token authority | Read actual migration, token helper, registration, handler and tests before changing source. | No alternate receipt store, token format, registry alias, issuer or worker was introduced. |

## DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT

- DID: implemented signed read-before-redeem recovery and typed original-receipt projection; retained the existing SQL authority, mutation path and registered contract; preserved read-only preview and truthful current-execution wording.
- EVIDENCE: original-handler red reproduced the exact recovery defect; 55 focused tests passed; the final corrected five-case malformed-input subset passed; scoped lint/formatting passed; source/dependency hashes and lease receipts are saved.
- FAILED: the red regression intentionally failed on the original source. No outstanding failure in the final focused checks is claimed resolved by omitting it.
- BLOCKED: no source blocker remains in this package. Target deployment must expose the existing receipt RPC; unavailable authority fails closed before spending a token.
- NOT DONE: independent final review, full integrated TypeScript/guard and deployed authenticated acceptance. No native database concurrency, provider send, production mutation, deployment or remote push occurred. Nonce consumption and the workflow command remain the existing two operations; this package does not claim a new atomic nonce-plus-command transaction.
- NEXT: root independently reviews the frozen commit and integrates it; Agent01 may align existing tool guidance without a new alias. Agent05 owns target activation/acceptance. Keep an unknown command's original request and token for reconciliation rather than automatically generating a replacement.
- Self-assessment: 9/10 for this bounded source-and-handler repair; withheld the remaining point for independent/integrated/deployed acceptance rather than treating local tests as those gates.
