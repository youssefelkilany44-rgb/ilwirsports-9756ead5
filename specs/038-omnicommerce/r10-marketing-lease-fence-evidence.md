# R10 marketing provider-start lease fence

## Candidate and scope

Base: `3ee8b7dc54f60e25398fdfaa6a658f3935d98c2a`. Isolated branch: `fix/omnicommerce-marketing-lease-fence`; worktree: `D:/app/ilwir-omnicommerce-marketing-fence`.

The coordinator confirms allocated migration 20261124224300 is not applied. The fix changes only its validate_lease function, the same function in its A04 candidate twin, and the native regression. The allocated migration retains its extra `SET LOCAL statement_timeout='30s';` line; that is the only remaining difference between the two SQL files. No external A04/root worktree was edited.

## Failure and correction

The original function checked lease expiry before locking consent and auth rows, then recorded send_started_at after those reads without checking expiry again. On exact PostgreSQL 17.6, an observer confirmed the validation call blocked on a consent-row lock. Releasing that lock after expiry made the original function return true and record a start 6.214 ms after the deadline. No provider was called.

The correction checks the real clock again after blocking reads. A materialized clock value then supplies both the recorded start and the final conditional write's lease/quiet-hour bounds. The write also retains the exact token, recipient and unused-start predicates, and the function returns FOUND. It does not remove a lock, extend a lease or revive an expired attempt.

## Exact hashes

| File | Before SHA-256 | Corrected SHA-256 |
|---|---|---|
| Allocated 224300 SQL | 36d3e043b1c3b99eccc93df118a40ebb358bab61b5030d7410995cb456c26ea0 | 503a2a158f4b2b84cc9a1f7a3d0c014aca4117d948db0d93cd5d08e68476b3bb |
| A04 candidate twin | 24ab1dec1a8b1698028334e06d0add0570a5c9dafadd3f06ea20c785eab10d13 | 2aa820a881c7b357e9593a779f70ad41dc524de99c685496f4a3ce83ea3673f6 |
| Marketing native harness | 899dfd41afde5348386d3b00ccff39c12735bc558c997ba150fc46573ab5dfdd | 58f613c25a62a64b89ab5496ef6c55d2f8943ba981c26a6838fcdc42c5d523c7 |

Original function body SHA-256: c5787fd8152536c4f9eddca0253ca7319ad5b621a81558b0fcc875bb86291a5a.
Corrected function body SHA-256: 7d38e515d6926dfa8759a9b016e49fad61dc8d2cd0f2eb88e4b17dc8f9d16ad1.

## Native evidence

- Both original unmodified harnesses passed first. Their existing concurrency checks did not expose this expiry-after-wait case.
- The new repository regression failed against the original SQL: marketing exit 1, with diagnostic `test t = f`; wishlist exit 0.
- Corrected marketing harness exit 0 (1.97 s) and wishlist harness exit 0 (0.97 s). The new regression observed one real blocking relationship, required validation=false and send_started_at=NULL, and verified existing expiry recovery produced failed=1, ambiguous=0 and reservation_expired_before_send.
- A separate observer fixture restored the exact original/corrected function bodies before the race, avoiding time-of-day substitutions for that proof. Original returned true after expiry; corrected returned false with no recorded start. Native body text matched the pinned SQL body exactly.
- The strengthened marketing concurrency case observed two workers blocked on the shared advisory key, then one ready, one skipped, one reservation and one queued delivery. The wishlist case held the first claim transaction open, observed NOWAIT SQLSTATE 55P03, received idle from the second claimant and committed one leased event.
- The stronger fixture models service_role BYPASSRLS and the coordinator-provided sandbox_exec SELECT/INSERT default grant. It verifies the legacy service-role queue/log write revocation despite BYPASSRLS.
- Runtime: official PostgreSQL 17.6 source archive SHA-256 e0630a3600aea27511715563259ec2111cd5f4353a4b040e0be827f94cd7a8b0, isolated single-worker build with existing OpenSSL 3.5.7 and real pgcrypto 1.3. The SHA-256('abc') probe matched the standard digest. No system package or global PostgreSQL installation was changed.

The full receipts are in r10-marketing-lease-fence-native.json. Selected complete native outputs and the failing assertion tail are in r10-marketing-lease-fence-native.log. The original immutable failure bundle and full red diagnostic remain in the agent bus under R10-wishlist-native-red-20261125.json and R10-marketing-fence-red-diagnostic.log.

## Rollout boundary

The published app source reported by the coordinator is 6ccf312f4c266c9e5cbc93baac7f7fc70a70da5f. Its old wishlist worker inserts the pending log before sending and skips on an INSERT error, so the new revocation fences fresh attempts. Already-claimed in-flight workers can still send; later receipt updates may fail. The old markProcessed helper ignores returned write errors, so quarantined events can be revisited. A false new policy flag does not control that old worker.

The candidate app at b0de19a gates wishlist work before RPC with ILWIR_OMNI_WISHLIST_ALERTS_ENABLED, and gates the new email branch with ILWIR_OMNI_EMAIL_CAMPAIGNS_ENABLED. Its broadcast route excludes marketing_email/promos from generic announcements. The old generic dispatcher has no channel exclusion, so existing active legacy campaign categories also require coordinator review.

Compatible order: publish reviewed new consumers with flags OFF; establish old-generation/in-flight quiescence separately; apply independently reviewed marketing then wishlist transactions with both DB policies false; verify exact catalog, ACL and legacy classification readback; retain OFF activation gates. If source-first publication is unavailable, a controlled pause/drain must provide that separation.

The unchanged native notify helper targets https://ilwirsports.app/api/public/hooks/wishlist-alerts and references public.get_cron_secret(). Its body SHA-256 is c083b42fbc40b737fc1528570ec77d38c8b26afc265a854e3f586610050bcf30; definition SHA-256 is ced9570a92c6846f1fc1fa23f9bf037265a93726d6ec7a196e18fd865aff2875. The coordinator must match the actual target definition. No production getter was called; the disposable fixture getter only returns NULL and has no pg_net implementation.

## Review and remaining limits

The exact-base automated review retains one R11 edited-existing-migration blocker. It is not suppressed; separate target evidence establishes the candidate has not been applied. Fresh independent SQL review remains mandatory.

Native fixtures use minimal base tables and the original reservation-authority prefix of the shared promo predecessor. The full harnesses intentionally alter only time-of-day checks inside disposable function definitions; real lease clocks remain unchanged. The exact-body observer uses unmodified validation logic. This is x86_64 native evidence, not a full aarch64 Supabase or provider rehearsal.

NOT DONE: independent corrected-SQL approval, full TypeScript/main guard, production dry-run/apply, source publication, old-worker drain proof, provider/UI acceptance or activation. No production SQL, provider send, secret access, push or deployment was performed by this lane.

## Skills used

| Skill | Invoked how | Effect |
|---|---|---|
| WorkBuddy hub | Read actual local SKILL.md and catalog | Selected the database persona rather than assuming it absent |
| Database Schema Design & SQL Query Tuning Expert | Read actual SKILL.md and complete database-operations persona | Required measured native contention, exact source/version pins and separate target acceptance |
| PostgreSQL official build guidance | Read PostgreSQL 17 pgcrypto and build documentation | Built exact 17.6 with OpenSSL and real pgcrypto in an isolated prefix |
