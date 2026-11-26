# Issued reward terms: release contract

Agent02 commerce lane. This is a bounded repair for Spec038 R5-05 and the owner's requirement that later merchant policy edits must not silently change issued rewards. It is not completion evidence for the whole reward journey or the broader commerce program.

## Package and deployment order

The existing `free-reward-core-candidate.sql` remains unchanged. Apply its reviewed dependencies and core first if they are absent, then the forward candidate `free-reward-issued-terms-candidate.sql`. Agent05 must reserve the final unique migration version after checking repository versions and actual target history. Do not overwrite an applied migration or infer its presence from a source file.

The new candidate's SHA256 is `17d87c27c95291482ad73364ded74ccaecdd85dc73d6e2ae874912d6ac62e6b1`. The unchanged core SHA256 is `09ac8a23f824a97f0240814f2854a9352e71eced31bb428a5c899463ef8323c0`. Recompute exact deployment bytes before applying.

The editor, MCP description and preview warning describe the repaired database behavior. Deploy that copy only after the exact compatible SQL is confirmed. No reward policy is enabled or seeded by this package; no cost is invented, and owner cost approval remains mandatory.

## Behavior and preserved contracts

- Redemption uses the grant's original discount, currency, expiry, issued variant targets, approved costs and retained margin floor. `effective_policy_revision` now equals the grant's original `policy_revision`.
- Editing or disabling a merchant policy affects future issuance. It does not suspend, narrow, extend or reprice an existing grant. Live product availability, actual current price, source claim validity, account identity, expiry, first-purchase restrictions and the shared welcome-benefit ledger still apply.
- An update trigger rejects changes to the eleven grant identity and term columns. It deliberately does not block the existing account-deletion cascade. Service clients retain read-only table access; issuance remains private and transaction-bound to the existing free claim.
- An incomplete historical cost fails closed as `source_unavailable`; the repair neither backfills nor substitutes today's costs.
- Existing stored/finalized order quotes replay byte-for-byte. A pre-repair, unfinalized preview tied to a later live policy revision must refresh. A preview already tied to the issued revision remains valid, subject to the existing live checkout checks.
- The shared welcome reservation, payment consumption, cancellation release, refund non-reset and normal/personalized checkout finalizers remain unchanged. This package adds no ledger, order rewrite, grant backfill or provider refund behavior.
- New or cleared editor costs remain blank and unknown. They cannot be previewed as an approved cost. Explicitly entered zero remains valid; the server schema still requires a nonnegative integer and the existing signed confirmation plus owner approval phrase.

Product and collection selection is a separate follow-up. This repair preserves each existing grant's exact variant scope and does not reconstruct historical eligibility from current collection membership.

## Target preflight and locking

Inspect actual migration history, schema and ACLs under Agent05's production migration authority. The following queries are read-only examples for the target preflight:

```sql
SELECT to_regclass('public.commerce_free_reward_grants'),
       to_regclass('public.commerce_free_reward_policies'),
       to_regprocedure('public.commerce_free_reward_quote_v1(uuid,jsonb,text)'),
       to_regprocedure('public.configure_commerce_free_reward_v1(uuid,uuid,uuid,jsonb,text)');

SELECT attname, format_type(atttypid, atttypmod), attnotnull
FROM pg_attribute
WHERE attrelid = 'public.commerce_free_reward_grants'::regclass
  AND attnum > 0 AND NOT attisdropped
ORDER BY attnum;

SELECT rolname,
       has_table_privilege(rolname, 'public.commerce_free_reward_grants', 'SELECT') AS can_read,
       has_table_privilege(rolname, 'public.commerce_free_reward_grants', 'INSERT,UPDATE,DELETE') AS can_write,
       has_function_privilege(rolname, 'public.commerce_free_reward_quote_v1(uuid,jsonb,text)', 'EXECUTE') AS can_quote
FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role');

SELECT oid::regprocedure, prosecdef, proconfig, proacl
FROM pg_proc
WHERE oid = to_regprocedure('public.commerce_free_reward_quote_v1(uuid,jsonb,text)');

SELECT tgname, pg_get_triggerdef(oid)
FROM pg_trigger
WHERE tgrelid = 'public.commerce_free_reward_grants'::regclass AND NOT tgisinternal;

SELECT pid, state, wait_event_type, wait_event, xact_start
FROM pg_stat_activity
WHERE datname = current_database()
  AND pid <> pg_backend_pid()
  AND (state = 'idle in transaction' OR wait_event_type = 'Lock');
```

Check the exact existing quote and finalizer definitions against the reviewed source before replacing the quote function. Do not expose customer rows or approved costs in public handoff logs. Confirm the database backup and forward recovery procedure before application.

The candidate is one transaction with a 5-second lock timeout and 30-second statement timeout. Trigger creation locks the grant table; function replacement and privilege changes commit atomically. An unavailable lock must abort and be rescheduled after inspection. Never kill unrelated transactions or relax the timeouts to force deployment.

## Postflight and recovery

Verify the exact migration receipt and function/trigger definitions, service-only quote execution, denied direct client writes and unchanged grant row counts/identity/term values. Use approved sandbox identities for actual quote and checkout acceptance. A migration receipt alone does not prove the customer journey.

Before commit, any SQL error rolls back the entire candidate. After commit, recover with a reviewed forward migration. Do not drop the guard or revert to current-policy term substitution as an emergency shortcut; both would weaken the accepted issued-term contract. Refresh an unfinalized stale preview through the existing quote authority instead of rewriting the grant or order.

## Verification status

The proposed native harness uses disposable PostgreSQL, the real core, checkout finalizers and stock/welcome authorities. It stages historical rows before applying this follow-up and includes independent sessions with observed blocking for duplicate redemption, policy-update overlap and the shared normal/personalized benefit. Unrelated membership and entitlement helpers are scoped fixtures, not acceptance claims.

The exact SQL passed 25 native PostgreSQL 18.6 groups on 2026-11-25 at 08:51 MYT. The tested harness SHA256 is `626db0687173c092359a71bdc4439867b3e4d5f4e2ebfb87bd8b6c57c37cca4e`; its only change from the reviewed proposal was removal of one extra blank line at EOF. The actual log is `outputs/agent02-reward-issued-native.log`.

The focused run passed 88 tests in eight suites, including all seven real Happy DOM editor cases, existing reward policy authority, commerce quote/resolver regressions and canonical MCP parity checks. It used the existing dependencies and one Vitest worker. The actual log is `outputs/agent02-reward-issued-focused.log`. SDK extraction and inventory passed with 239 registered tools, 60 output schemas, 193 direct guard observations and zero reported problems. These runs overlap earlier registry coverage and must not be added as wholly unique program coverage.

Scoped lint introduced no additional rule violations. The editor, MCP descriptor and new test have zero reported errors; the policy service retains two pre-existing explicit-any findings and a pre-existing empty-catch finding. No lint rule or test assertion was disabled. Exact candidate independent review, full repository guards and normal branch push are recorded separately in the lane handoff when completed; this document does not claim those later stages or production acceptance.

Agent05 owns production application, coordinated source release and signed-in acceptance. Required live journeys include original-term eligibility after a future-policy edit, approved zero versus unknown cost, one account-bound reservation, successful sandbox payment consumption, cancellation release, and no fresh benefit after refund. Provider refunds, marketing delivery, consent events and the entire premium customer journey require their own evidence.
