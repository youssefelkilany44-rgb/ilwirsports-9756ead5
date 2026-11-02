# Six carry-over branches: reviewed dispositions (2026-11-01)

## 2026-11-03 reconciliation

- `work/p2-03`: the safe fixture subset including migration `20261102142902` is LIVE_DB_PROVEN. The unsafe historical writer remains excluded. Team season-close writes are temporarily paused in `1c32fe8e1` while preserving tie-ordering source. An atomic replacement and concurrent-writer proof remain open. The older "unapplied" note below is historical.
- `work/p2-07`: the compatible replacement is integrated and migration `20261103040000` is LIVE_DB_PROVEN. The older "blocked until compatible rollout" table entry below is historical; PostgREST cache and deployed evidence remain open.
- `work/p2-01`: test-only delta; current Flex tests follow the included lifecycle and no missing production code was identified.
- `work/p2-06` and `work/p2-08`: retain broader current tests and reconcile genuinely missing assertions only; no production blocker identified.
- `work/p2-02`: award projection and tie concerns remain open for their own scoped repair; do not merge the unsafe branch mechanically.

## 2026-11-02 23:20 MYT update

The p2-07 compatible subset is integrated at `b5a8aa506`: an additional, distinctly named service-role RPC writes review status atomically while preserving the legacy 11-argument function. Root focused tests passed 61/61 and a synthetic PostgreSQL 17 proof covered legacy named/positional calls, new review states, audit rollback and grants. Migration `20261103040000` was applied with exact-source tracking and independently read back (SHA256 `db08d35e2d68309e59e6d564f2a4f43cb81f40be56490519c6517e5999aeccd7`); the old function definition and ACL remain intact. PostgREST schema-cache HTTP behavior and deployed paths are still unverified. Never apply the old p2-07 migration `20261026181000`.

## 2026-11-02 update

The safe fixture-stage subset of p2-03 is integrated at `8f690f11b`, `01b17dc3f`, `d3fbc0b08`, and `0ba8bbae9`. It rejects completed/archived season replacement, binds confirmation to a locked fixture snapshot, gives active fixtures-stage grantees a minimal scoped season projection, and wires the staff panel and MCP preview/confirm flow. Worker-focused backend tests passed 71/71; UI/MCP tests passed 34/34 in the final runs (17 MCP, 3 season picker, 4 fixture UI, 10 permissions). Root must still run combined-candidate checks, full TypeScript/guard, target SQL rehearsal and readback, and deployed staff/MCP journeys. New migration `20261102142902` is unapplied.

The older p2-03 migration `20261026180000_league_staff_stage_rpcs.sql` is not on this candidate and is not tracked live. It also includes approval, rejection, results and close RPCs; it must not later be applied unchanged because it would replace the hardened fixture signature with an unsafe older writer. The fixture subset does not complete the other p2-03 stages or season-close race repair. Other rows below remain open as stated.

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
