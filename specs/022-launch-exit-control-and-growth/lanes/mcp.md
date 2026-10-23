# Lane MCP: status (only this lane writes here)

status: in progress
tasks: 4/19 (T050-T052 and T067 closed; T053-T066 and T068 open)
last_commit: abd68eb7f (T067 lane evidence checkpoint; T067 source/tests at 046e40713)
focused_tests: T052 `022-mcp-admin-live-pulse` 5/5; `admin-pulse-error-integrity` 4/4; `all-mcp-tools-registered` 5/5; `mcp-registry-count` 4/4 (18/18). T067 sanitizer/error-contract set: 4 files, 22/22 passed (`mcp-tool-error-contract-d9` 3, `mcp-import-status-read-errors` 9, safe normalization 8, safe telemetry 2); D9 checks the full `[code] tool: message — hint` shape on handler and protocol paths, and wrapper regressions cover rate-limit and null-handler results. D9 verifies installed mcp-js matches the exact lockfile entry (lock/installed 0.20.1); package and lock were not changed. Final incremental TypeScript check exited 0 (session 8017); `git diff --check` clean. T053 verified but unchecked: four focused files passed 18/18 (admin-errors 6, D9 contract 3, registration guard 5, registry count 4). The first incremental TSC session 62813 exited 1 with four TS2345 test-call errors from omitted Zod-defaulted limit, group_id, and occurrence_limit inputs; typed test calls now pass those fields explicitly. Fresh incremental TSC session 73484 exited 0.

## REQUESTS to other lanes
- none

## REQUESTS received (done?)
- AD: T058 article create/delete/status tools unblock the article engine — pending.
- ADM: T063 depends on feature-flags.functions.ts; ADM T072 is committed, so dependency is unblocked — pending.
- SM: T058 requests a narrow `store-set-article-status.ts` sanitization using `classifyToolError` and a static SQLSTATE-only safe database error helper; preserve static audit error statuses — helper `safeDatabaseError` is now available, but that tool file remains untouched and this request stays pending for T058.
- ADM/root: T054 cancellation preview fix is committed in `68dbe6c0c`; when T054 begins, transplant only the `starts_at` → `start_at` correction in `src/lib/staff-surfaces.functions.ts` (do not take unrelated coordinator changes) — pending.
- SM/root: T067 central error normalization now produces `[code] tool: message — hint` for handler, protocol-validation, rate-limit, and null-handler failures; database details are removed, safe domain refusal text is retained, and the D9 test verifies the exact lockfile package pin. Focused 22/22 and full incremental TypeScript pass; T067 is closed in `tasks.md`.
- SM/root: T058 `_import-status.ts#importStatusFor` now retains a validated SQLSTATE and returns only a safe static classification. Focused and full TypeScript checks pass; the separate `store-set-article-status.ts` request remains pending for T058.
- Root: T053 may use only the provenance-preserved spec-021 G5 store snapshot as a store-scoped reference. The 2026-10-20 snapshot has 40 rows / 493 occurrences; it does not establish all-route, SW, or RPC baseline coverage. The wrapper exposes `scope: store_only`, `complete: false`, and `new_group_count: null`; T053 stays unchecked until complete baseline acceptance is evidenced.
- LG: reviewed the six-line empty-season guard in the coordinator checkout's `admin-season-close-readiness.ts`. It adds a blocker only when both fixture and flex-match sets are empty; the LG behavioral suite passed 13/13, including a settled-season READY negative control. The change remains LG-owned in the coordinator checkout and was not copied into this MCP branch; integration is still pending.

## TIER PERK IDEAS (owner approves in Phase C)
- Proposal only: Pro-tier, read-only personal sports-activity recap through MCP, scoped to the signed-in member and excluding worship data; no implementation in this lane.

## SKILLS TABLE
| Skill | Invoked how | What it changed |
|---|---|---|
| `fable-5.1-intelligence-superpowers` | Read the installed skill instructions before implementation | Kept the change evidence-first and complete. |
| `mcp-server-patterns` | Read the installed MCP-specific skill instructions | Applied the existing reason, request-context, audit-wrapper, and explicit-registry patterns. |
| `frontend-patterns` | Read the installed task-adjacent skill instructions | Preserved bounded projections and accessible tool descriptions without changing UI surfaces. |
| `security-review` | Read the installed security checklist before changing error and telemetry paths | Kept database messages, secrets, and detected contact data out of MCP results and durable error telemetry. |
| `engineering-sre` | Read the installed task-adjacent observability workflow | Kept the error report bounded, projected, and explicit about baseline coverage. |
| error-handling | Read the installed skill instructions before checkpoint verification | Kept generic MCP error messages distinct from private server details during review. |

## Blockers
- NOT DONE: T053 remains unchecked because the 2026-10-20 G5 reference is store-only. Preserve baseline_diff.scope=store_only, complete=false, new_group_count=null. The all-route, SW, and RPC baseline remains unavailable; no production SQL, live MCP request, or audit write occurred.
- Next: Stop at T053 for coordinator review. T054/T058/T063 and all later tasks remain unstarted by this checkpoint.

## 2026-10-23 T053 checkpoint verification

- DID: Reconfirmed the exact eight-path staged snapshot after tests and TypeScript; source/test hashes remained unchanged, with no unstaged tracked changes.
- EVIDENCE: The four focused suites passed 18/18. Incremental TSC command node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json --incremental --tsBuildInfoFile "$env:TEMP\ilwir-mcp-t053-20261023.tsbuildinfo" exited 0 in session 73484. The staged whitespace check was clean.
- FAILED: The first default-sandbox Vitest startup hit EPERM while writing Vite's temporary config under the shared node_modules junction; the same four suites passed under the narrow write escalation. The first TSC's four TS2345 errors were corrected as recorded above; no current gate is failing.
- BLOCKED: Available G5 evidence remains store-only and does not establish all-route, service-worker, or RPC baseline coverage.
- NOT DONE: T053 remains unchecked. No live MCP request, production SQL, database audit write, build, push, or Phase D verification occurred.
- NEXT: Stop at T053 for coordinator review. Do not start T054, T058, T063, or later tasks in this checkpoint.
- self-score: 8/10.