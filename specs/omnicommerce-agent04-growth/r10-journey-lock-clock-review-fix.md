# R10 journey provider-start clock correction

## Review finding and reproduced failure

Independent review of root `734e93ac06ad0a88798a258af7a29b381f0aafdb` found that a provider-start timestamp was captured before advisory, journey/contact, or source-row waits. The old timestamp could authorize a send after the wait crossed a quiet-hour, horizon, or claim-lease boundary. The unchanged journey SQL `282b9e597eb6fc2f46b5da33d9bf3c54b3ab759cbd87be32aff7d3225260a3ee` failed the new observed-lock regression at 2026-11-25 09:23 MYT: email quiet-hour advisory wait returned true after the boundary. The failing native receipt and log are retained under `evidence/r10-journey-clock/red-*`.

## Correction

The private `omni_free_journey_time_reason` samples no new locks. Authority/source locks are acquired first; final time decisions use a fresh clock after those waits. Email start checks its still-owned lease, horizon, global/custom quiet hours and shared cap with that final sample, then records the same sample in the contact, reservation and email-intent receipts. Push journey authorization refreshes time after its journey and source waits. Contact claims also issue their new lease from a fresh clock after source work.

The shared root push start fence now rechecks the device claim lease after promotional and linked-journey guards. Expiry raises `push_claim_expired_before_provider` so the entire transaction, including linked stage-start and cap retiming, rolls back. The actual worker rejects that failed start RPC before provider I/O and does not fabricate settlement or completion. Existing uncertain-provider and expired-unstarted-contact review behavior remains unchanged.

## Native regression evidence

All runs used owned disposable PostgreSQL 17.6 clusters off the owner's PC. Every cluster was stopped by the fixture runner. No production database, provider, customer or schedule was touched.

- Red reproduction: 09:23 MYT, exit 1, old journey/root receipt SQL.
- Corrected journey fixture: 09:24 MYT, exit 0. All original cases plus ten independent-session cases passed. Each case first observed the provider session blocked on a held lock using `pg_stat_activity` and `pg_blocking_pids`, then crossed its clock boundary, then released the lock.
- Cases: email quiet-hour advisory/source waits; push quiet-hour journey/source waits; email/push horizon expiry; email lease expiry; fresh email/push recorded start times; root device-claim expiry with atomic linked-stage rollback.
- Root native receipts: 09:27 MYT, exit 0, including real contention, ACL, replay, rollback, registration CAS, stable pages, cancellation, lease uncertainty and truthful aggregation.
- Root combined approval/delivery fixture: 09:27 MYT, exit 0, actual canonical approval, audience, delivery chain, revocation, cancellation, recovery and late receipts.
- Actual worker suite: Windows PID 14980, test start 09:28:51 MYT, 18/18 tests, exit 0. Scoped ESLint and Prettier check exited 0. The new test proves one failed start attempt, zero provider calls, zero settlements and zero fabricated campaign completion.

Commands:

```text
scripts/test-omnicommerce-free-journey-native-pg.sh
scripts/test-omnicommerce-push-native-pg.sh
scripts/test-omnicommerce-push-integrated-native-pg.sh
node node_modules/vitest/vitest.mjs run --project unit --maxWorkers 1 --minWorkers 1 src/test/omnicommerce-push-v2-worker.test.ts
node node_modules/eslint/bin/eslint.js src/test/omnicommerce-push-v2-worker.test.ts
node node_modules/prettier/bin/prettier.cjs --check src/test/omnicommerce-push-v2-worker.test.ts
```

The native scripts ran through the existing disposable PG17 fixture runner; exact source hashes, binary hash, timestamps, exits and log hashes are recorded in the adjacent JSON receipts. These are fixture acceptance, not production/device delivery evidence.

## Candidate hashes and integration

| Candidate | SHA-256 |
| --- | --- |
| `free-product-journey.sql` | `a5f08a7764e6c3cae91b19fce2efc2d825858be5bdc9eb07e0c490baf74e2172` |
| `push-delivery-receipts.sql` | `2cf8375101304ab14ba285263da881f60c8de5bded5e2e32bba7018b8b4429da` |
| `push-campaign-approval.sql` (unchanged dependency) | `3e5936a94adee9c3fb15284a18d3c4720ee5d355b384fbf5cc038313c2003554` |
| journey native runner | `34d4a43b90e8746d8bc1b4c4181146ec9699b1597edfb8a4c598d307d91bc8a7` |
| observed-lock clock fixture | `d5729978743529086b5704ee5d2111f46d64e37e9cb8b0ce77adf2c308de823e` |

These hashes supersede earlier candidate hashes for the two changed SQL files. They are candidate documents, not applied production migrations. Agent05 must use the exact reviewed candidates in the compatible migration order already specified by the lane handoff. There are no new runtime flags and no new public RPC or caller changes; the time helper is private and revoked from all caller roles. Final independent re-review, exclusive full guard, remote feature push, Agent05 integration/migrations and live acceptance remain required. No main promotion or Lovable publication is claimed here.
