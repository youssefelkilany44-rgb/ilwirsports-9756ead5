# Contract: Guarded Assistant and MCP Actions

## Authority rule

MCP is a second interface to existing product authority, not a second authorization system. Browser and assistant mutations call the same owning server function/RPC and retain RLS, staff/host guards, audit, and no-fabrication rules.

## Role/action matrix

| Actor | Supported reads/actions | Protected mutation requirement |
|---|---|---|
| Guest/unauthenticated | Only explicitly public read tools | No sensitive mutation; authenticate first |
| Player | Own eligible session/lineup/profile/store reads and existing self-service actions | Existing self-action guards; host/staff actions refused |
| Host/co-host where already authorized | Own-session reads and existing host operations | Preview + exact confirmation for sensitive operations; owning host guard rechecked |
| Store manager/admin/staff | Only operations granted by existing role guards | Existing role-specific preview/confirmation/audit; no inferred extra privilege |

The implementation task must enumerate actual registered tools and tests rather than treating this table as proof every tool exists.

## Confirmation contract

Sensitive mutation flow:

1. Authenticate actor and evaluate the existing action guard.
2. Load current target through the authorized read path.
3. Validate arguments and produce a human-reviewable preview with concrete impact.
4. Issue the existing confirmation token bound to actor, tool, target, argument/state fingerprint, expiry, and nonce.
5. On confirm, re-evaluate authority and redeem the token before calling the owning mutation.
6. Return structured applied/refused guidance without secrets or unrelated private data.

Refuse before protected write when confirmation is missing, expired, replayed, wrong actor, wrong tool/target, wrong arguments, or stale because target state changed.

## Lineup extension

`host_set_lineup` gains optional `bench_per_team` (integer 0–99). Preview reports proposed per-team bench capacity and player displacement. Fingerprint includes the new argument and lineup snapshot. Apply calls `saveLineupSettings`; no direct table update or new bench-only tool is added.

## Review/story link consistency

Assistant tools returning review links use `buildSessionReviewMcpLinks`. Story summaries use `getSessionArticleSummary`. Premium slug and UUID fallback semantics match the product; private drafts return no public story URL.

## Negative controls

For every sensitive tool family exercised, test:

- player attempting host/staff action;
- missing token;
- stale/changed-state token;
- reused token;
- wrong actor/tool/target;
- expired token;
- server-function/RPC refusal after an otherwise valid preview.

Assert both safe structured refusal and unchanged protected state. Local in-memory tests do not prove live MCP registration or deployed authorization; those remain separate checks through the authorized path.
