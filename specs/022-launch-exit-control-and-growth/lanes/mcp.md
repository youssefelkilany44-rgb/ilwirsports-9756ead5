# Lane MCP: status (only this lane writes here)

status: in progress
tasks: 2/19 (T050-T051 closed; T052-T068 open)
last_commit: 91486ec5e
focused_tests: T051 `022-mcp-admin-user-activity-timeline` 4/4; `admin-journey-access-audit-021` 6/6; `all-mcp-tools-registered` 5/5; `mcp-registry-count` 4/4 (19/19); incremental tsc exit 0; git diff --check clean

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

## Blockers
- None for T052. T054 and T058 prerequisites are recorded above; obtain the T054 correction from root and the exact T058 helper changes before those tasks.
