# R10 journey consumer compatibility with current reward authority

## Pin and scope

This bounded Agent04 package updates the disposable journey fixture to the actual Agent02 reward read contract. It is not a production migration, complete reward migration rehearsal, provider send or whole-program acceptance.

- Worktree: `D:/app/ilwir-omnicommerce-agent04-journey-authority-r10`.
- Branch: `feat/omnicommerce-04-journey-authority-r10`.
- Parent base: `24fa12b62fc50115ca9cda025b0309bec947ea8d`.
- Agent02 source: `30f7ce501af728fe3d6516228b7e190b42878e35`.
- Implementation ownership: `/root/analytics_report_truth`, recorded in shared-bus `R10-AGENT04-JOURNEY-AUTHORITY-CLAIM.md`.
- Earlier UI `018aa5e9503ee92e7646dba340ba81152c74d7e2` and analytics `9fc6c0842d50b9344d5855dd36dd0b921bd4940a` packages remain frozen.

## Contract correction

The old quote fixture was copied from the pre-repair core. It read the current merchant policy and substituted its revision into `effective_policy_revision`. The current issued-terms and scope candidates instead preserve the original grant's policy revision, percentage, currency, expiry, target costs and margin floor. Later merchant policy edits or disabling future issuance do not revoke those issued terms.

`scripts/fixtures/omnicommerce-free-reward-quote-authority.sql` now contains the exact final `commerce_free_reward_quote_v1` and its private `commerce_free_reward_scope_shape_v1` helper, including their ACL statements, extracted byte-for-byte from the pinned scope candidate. The existing fixture's schema adds the actual nullable policy `scope` and grant `issued_scope` columns. It does not infer historical scope.

The fixture seeds explicit paid targets and synthetic approved costs, then replaces the obsolete revision-drift refusal with both legacy and scoped grant proofs: the original cart quote, grant fields and frozen journey receipt remain unchanged after future policy revision/percentage/expiry/cost/margin changes and policy disable. A subsequent day-three contact still uses those same issued terms. An explicit journey-policy pause continues to block dispatch separately.

Negative cases use the actual read authority and helper: JSON-null scope, missing provenance, mismatched resolved target and malformed-scope enrollment; a cancelled original source order; pending/pending-review welcome reservations, paid/refunded redemption and an unverified cancelled reservation. Malformed scope/source and redeemed rewards stop permanently; reservations defer. Each refusal verifies that no provider-start intent or promo reservation was created.

The malformed stored rows are deliberate fault injection into the disposable consumer schema. This fixture does not install Agent02's configuration/issuance/immutable-write triggers or replace their complete native migration tests. No production CHECK, trigger or access control was disabled.

## Exact dependencies

| Dependency | SHA-256 |
| --- | --- |
| Agent02 unchanged core | `09ac8a23f824a97f0240814f2854a9352e71eced31bb428a5c899463ef8323c0` |
| Agent02 issued terms | `17d87c27c95291482ad73364ded74ccaecdd85dc73d6e2ae874912d6ac62e6b1` |
| Agent02 scope | `15f45d101b6f28a898aa97596a468ef09bbd8368e210684a15ad3a9a44717669` |
| Copied shape helper and ACL | `c1ccc43c6b64e87bc6c387deec1bd39b9cdee32eecc247b97fb36293fbc4cadb` |
| Copied quote and ACL | `4fab39c2a1a4a4efe4ed6141cd5f9bb985c9495a8d874a706f3e19c27783b1d4` |
| Unchanged journey SQL at base | `a5f08a7764e6c3cae91b19fce2efc2d825858be5bdc9eb07e0c490baf74e2172` |
| Supplied root receipt overlay used only in assembled native inputs | `e0096672b1945a96fb4defbeb7d57506a15a0623dac7ed4b5752ec0884383a62` |

`source-provenance.json` records those pins and the exact upstream comparison. The worktree's receipt SQL remains the original base bytes (`2cf8375101304ab14ba285263da881f60c8de5bded5e2e32bba7018b8b4429da`). Root owns the reviewed receipt correction; this package does not include it.

## Executed native evidence

The existing off-PC `r10_pg17_fixture_runner.py` assembled an owned, disposable localhost-only PostgreSQL **17.6** cluster with the unchanged journey SQL, the exact supplied receipt overlay and the actual updated quote/helper. It executed `scripts/test-omnicommerce-free-journey-native-pg.sh` and stopped the cluster afterward.

1. **Red:** exact current quote/helper plus the old cases failed at `reward revision drift stops frozen copy`, exit **3**. This reproduced the obsolete fixture expectation; no implementation incompatibility was concealed. See `native-red.txt` and `native-red-receipt.json`.
2. **Green:** corrected contract cases and the entire existing combined journey runner passed, exit **0**. The log records four new authority result groups, all **ten observed clock-boundary lock cases**, and the retained two-session concurrent-start/source-revocation fences. See `native-green.txt` and `native-green-receipt.json`. This is one combined native run, not a sum of unrelated test totals.
3. `bash -n scripts/test-omnicommerce-free-journey-native-pg.sh` passed. Direct comparison verified both copied function/ACL segments exactly match the pinned upstream bytes.

The receipt binds every assembled SQL/runner input by SHA-256 and records the server binary, isolated port, timestamps, exit and log hash. No provider/network send, production connection, Windows test worker, full TypeScript or build was used.

## Integration and remaining gates

No runtime journey, receipt, product-producer, UI, registry, payment or grant implementation changed. No migration was staged or applied. The existing accepted journey consumer is compatible with the pinned current Agent02 quote under these tested conditions.

Parent must independently review the final fixture commit and integrate it alongside its exact reviewed receipt correction. Agent05 must separately rehearse and apply the complete compatible Agent02 core → issued terms → scope chain plus journey dependencies, then verify the imported and served source and approved live/sandbox journeys. This local consumer fixture does not prove migration history, Lovable deployment, actual reward issuance or delivery.

NOT DONE: actual independent review, parent integration, protected release gates, production migrations and signed-in live acceptance. Next action: review the exact pinned commit; then integrate without overwriting root-owned SQL. Owner action: none.

## Skills actually loaded

| Skill | Invoked how | Applied guidance |
| --- | --- | --- |
| `wb-workbuddy` | Installed `SKILL.md` and actual specialist catalog | Selected an existing database specialist rather than inventing a capability. |
| `wb-expert-database-schema-design-sql-query-tuning-expert` | Complete installed `SKILL.md` | Verified exact PostgreSQL authority and real native behavior before reporting compatibility; kept production changes separate from disposable evidence. |
