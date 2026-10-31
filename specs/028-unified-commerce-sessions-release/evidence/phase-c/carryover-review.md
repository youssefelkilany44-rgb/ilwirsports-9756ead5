# Six carry-over branches: reviewed dispositions (2026-11-01)

Candidate excludes the unsafe source branches below. They are not treated as merged, repaired or runtime-proven. A scratch worktree was used to inspect merges; its p2-03 conflict was aborted. The completed Spec 028 lanes remain preserved in the candidate.

| Branch | Disposition | Evidence and required next work |
|---|---|---|
| work/p2-02 | BLOCK source integration | MVP board reads private league_mvp_votes through caller RLS (leaders-data.ts); ordinary spectators see incomplete/empty awards. Tie handling differs between board and fixture. Media fixture labels join league_teams inaccessible to stage grantees. Need safe winner aggregate, consistent existing award rule, safe team projection. |
| work/p2-03 | BLOCK source integration | Staff SQL write-fixtures accepts cross-season/unconfirmed team UUIDs; close-season trusts client playoff roster/seed and lacks a season lock. Existing team reads and update trigger still deny stage grantees. Repair authorization/data validation and concurrent close in forward-only migrations, with direct-RPC and RLS negative tests, before inclusion. |
| work/p2-07 | BLOCK until compatible rollout | Drops the 11-argument create RPC and requires 12 arguments. Old/new source cannot safely straddle that migration without compatibility. Preserve atomic pending-review creation and provide compatible deployment/migration sequence before inclusion. |
| work/p2-01 | Reviewed test-only delta, not integrated yet | Two Flex source assertions follow current owning code. Focused checks still required; latest-create-RPC assertion must follow the included implementation. |
| work/p2-06 | Preserve existing broader test | Add/add conflict with current league-no-xp-change.test.ts. Do not overwrite coverage; reconcile only genuinely additional assertions. |
| work/p2-08 | Skip mechanical merge | Current tests substantially replicate this delta; both files conflict. Any missing assertions require explicit reconciliation, not duplicate replacement. |

Root independently inspected p2-03 fixture and close SQL: no team-season/confirmed-membership validation in the fixture loop; no season lock around playoff lookup/create. Scoped staff authorization alone does not validate caller-supplied season data. No production migration has been applied.

These are unresolved Phase C integration/release dependencies. They do not justify changing original completed checkboxes or claiming all specifications converged. Local Spec 028 repair acceptance and deployed release acceptance remain separate.