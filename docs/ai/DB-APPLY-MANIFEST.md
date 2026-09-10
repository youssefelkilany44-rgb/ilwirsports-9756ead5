# DB Apply Manifest

## CURRENT MAIN CONVERGENCE

Read [`RELEASE_POINTER.md`](RELEASE_POINTER.md) first. The three new files are
still `NOT_APPLIED`; no SQL was executed in this checkpoint. Use the exact
states and dependency order in the pointer, not older apply prose below.

Status: proposal only. No agent in this packet applies production SQL.

## Dependency and order

1. `20260909_laneC_signed_action_consumptions_NOT_APPLIED.sql` creates the base table.
2. `20260910_signed_action_consumption_outcomes.DRAFT.sql` adds outcome durability, RLS, and
   explicit service-role grants. SHA256: `80AEBB37C888390FAA385446100261107974F7884373DF5F1F82FACA8B18AE8B`.
3. `20260909120000_join_session_no_kicked_reactivation_NOT_APPLIED.sql` remains a separate owner
   decision and is not rewritten or moved by this packet.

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
