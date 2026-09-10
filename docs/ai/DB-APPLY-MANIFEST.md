# DB Apply Manifest

## CURRENT STATE — 2026-09-10 (gates closed)

Read [`RELEASE_POINTER.md`](RELEASE_POINTER.md) and
[`FINAL_CONVERGENCE_LEDGER.md`](FINAL_CONVERGENCE_LEDGER.md) first. All three
outstanding items are now resolved; the prose below is historical.

1. `20260909_laneC_signed_action_consumptions_NOT_APPLIED.sql` — **APPLIED** as a
   single additive forward migration that also carries the outcome columns. The
   shipped `consumeSignedAction()` path failed closed without it.
2. `20260910_signed_action_consumption_outcomes.DRAFT.sql` — **SUPERSEDED**; its
   columns, check constraint, RLS, grants and index are in the applied migration.
   Do not apply it separately.
3. `20260909120000_join_session_no_kicked_reactivation_NOT_APPLIED.sql` —
   **ALREADY_APPLIED** in effect; the live `join_session` rejects kicked users.
   The file itself is **STALE** and must not be replayed: it predates the live
   phone/profile, `gender_restriction` and `joins_locked` behaviour.

Preflight: confirm the exact migration history, table/constraint names, service-role execution
context, no client grants, and a staging backup. Postconditions: columns/check constraint exist,
RLS is enabled, `anon`/`authenticated`/`public` have no table privileges, service role can
claim/update/read outcomes, duplicate nonce remains rejected, and kicked users cannot reactivate
through the separately reviewed direct RPC contract.

Recovery: stop on any failed preflight/postcondition; preserve failed consumption and financial
history; restore only through the owner-approved database backup/migration procedure. Do not
delete claims to make a test pass. PGlite cannot prove PostgreSQL/PostgREST concurrency or live
RLS behavior.

Required scripts: `node scripts/verify-owner-apply-sql.mjs` and disposable local fixture
`node scripts/verify-commerce-migrations.mjs --release-precheck`. Production apply, provider
callbacks, and deployed/TestSprite verification remain owner-authorized external gates.
