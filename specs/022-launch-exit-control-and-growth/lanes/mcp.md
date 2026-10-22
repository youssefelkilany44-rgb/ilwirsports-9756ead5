# Lane MCP: status (only this lane writes here)

status: in progress
tasks: 3/19 (T050-T052 closed; T053-T068 open)
last_commit: e65d4a161
focused_tests: T052 `022-mcp-admin-live-pulse` 5/5; `admin-pulse-error-integrity` 4/4; `all-mcp-tools-registered` 5/5; `mcp-registry-count` 4/4 (18/18). First incremental tsc found two direct-handler test inputs missing the Zod-defaulted `include_internal_test`; fixed those inputs and reran incremental tsc exit 0. `git diff --check` clean before the task commit.

## REQUESTS to other lanes
- none

## REQUESTS received (done?)
- AD: T058 article create/delete/status tools unblock the article engine — pending.
- ADM: T063 depends on feature-flags.functions.ts; ADM T072 is committed, so dependency is unblocked — pending.
- SM: T058 requests a narrow `store-set-article-status.ts` sanitization using `classifyToolError` and a static SQLSTATE-only safe database error helper; preserve static audit error statuses — pending; coordinate exact diff before adopting.
- ADM/root: T054 cancellation preview fix is committed in `68dbe6c0c`; when T054 begins, transplant only the `starts_at` → `start_at` correction in `src/lib/staff-surfaces.functions.ts` (do not take unrelated coordinator changes) — pending.
- SM/root: T067 central error normalization must produce `[code] tool: message — hint` without raw database text, while retaining expected domain refusal messages — pending.
- SM/root: T058 `_import-status.ts#importStatusFor` currently drops SQLSTATE into `read_failed` and returns raw `error.message`; retain/classify SQLSTATE and return a safe static message — pending.

## TIER PERK IDEAS (owner approves in Phase C)
- Proposal only: Pro-tier, read-only personal sports-activity recap through MCP, scoped to the signed-in member and excluding worship data; no implementation in this lane.

## SKILLS TABLE
| Skill | Invoked how | What it changed |
|---|---|---|
| `fable-5.1-intelligence-superpowers` | Read the installed skill instructions before implementation | Kept the change evidence-first and complete. |
| `mcp-server-patterns` | Read the installed MCP-specific skill instructions | Applied the existing reason, request-context, audit-wrapper, and explicit-registry patterns. |
| `frontend-patterns` | Read the installed task-adjacent skill instructions | Preserved bounded projections and accessible tool descriptions without changing UI surfaces. |

## Blockers
- None for T052. Next: implement the accepted SM `_telemetry.ts` error-normalization and `_import-status.ts` SQLSTATE-safe helper requests before resuming the numbered MCP tasks. T054 and article/status T058 prerequisites remain recorded above.
