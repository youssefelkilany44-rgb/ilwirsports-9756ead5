# Lane MCP: status (only this lane writes here)

status: in progress
tasks: 4/19 (T050-T052 and T067 closed; T053-T066 and T068 open)
last_commit: 046e40713 (T067 MCP error-line normalization source/tests)
focused_tests: T052 `022-mcp-admin-live-pulse` 5/5; `admin-pulse-error-integrity` 4/4; `all-mcp-tools-registered` 5/5; `mcp-registry-count` 4/4 (18/18). T067 sanitizer/error-contract set: 4 files, 22/22 passed (`mcp-tool-error-contract-d9` 3, `mcp-import-status-read-errors` 9, safe normalization 8, safe telemetry 2); D9 checks the full `[code] tool: message — hint` shape on handler and protocol paths, and wrapper regressions cover rate-limit and null-handler results. D9 verifies installed mcp-js matches the exact lockfile entry (lock/installed 0.20.1); package and lock were not changed. Final incremental TypeScript check exited 0 (session 8017); `git diff --check` clean.

## REQUESTS to other lanes
- none

## REQUESTS received (done?)
- AD: T058 article create/delete/status tools unblock the article engine — pending.
- ADM: T063 depends on feature-flags.functions.ts; ADM T072 is committed, so dependency is unblocked — pending.
- SM: T058 requests a narrow `store-set-article-status.ts` sanitization using `classifyToolError` and a static SQLSTATE-only safe database error helper; preserve static audit error statuses — helper `safeDatabaseError` is now available, but that tool file remains untouched and this request stays pending for T058.
- ADM/root: T054 cancellation preview fix is committed in `68dbe6c0c`; when T054 begins, transplant only the `starts_at` → `start_at` correction in `src/lib/staff-surfaces.functions.ts` (do not take unrelated coordinator changes) — pending.
- SM/root: T067 central error normalization now produces `[code] tool: message — hint` for handler, protocol-validation, rate-limit, and null-handler failures; database details are removed, safe domain refusal text is retained, and the D9 test verifies the exact lockfile package pin. Focused 22/22 and full incremental TypeScript pass; T067 is closed in `tasks.md`.
- SM/root: T058 `_import-status.ts#importStatusFor` now retains a validated SQLSTATE and returns only a safe static classification. Focused and full TypeScript checks pass; the separate `store-set-article-status.ts` request remains pending for T058.

## TIER PERK IDEAS (owner approves in Phase C)
- Proposal only: Pro-tier, read-only personal sports-activity recap through MCP, scoped to the signed-in member and excluding worship data; no implementation in this lane.

## SKILLS TABLE
| Skill | Invoked how | What it changed |
|---|---|---|
| `fable-5.1-intelligence-superpowers` | Read the installed skill instructions before implementation | Kept the change evidence-first and complete. |
| `mcp-server-patterns` | Read the installed MCP-specific skill instructions | Applied the existing reason, request-context, audit-wrapper, and explicit-registry patterns. |
| `frontend-patterns` | Read the installed task-adjacent skill instructions | Preserved bounded projections and accessible tool descriptions without changing UI surfaces. |
| `security-review` | Read the installed security checklist before changing error and telemetry paths | Kept database messages, secrets, and detected contact data out of MCP results and durable error telemetry. |

## Blockers
- NOT DONE: `store-set-article-status.ts` remains untouched for MCP T058; T053-T066 and T068 remain open; no production SQL, live MCP request, or live audit write was performed. T054 and the article engine T058 dependency remain open.
- Next: resume at the earliest open MCP task, T053.
