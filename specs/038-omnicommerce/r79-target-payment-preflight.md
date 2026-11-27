# R79 — target-bound payment recovery, 2026-11-27

Owner reports published screen still read-only. Verified GitHub main and Lovable source both a500cb3474e052026479b88b13d2670cea3bc33e. The blocking authority RPC is absent in production PG17.6. Prior Spec 028 UI is present in history at 9be926e1a. Existing code deliberately hides its editors; no CSS or Publish fix can remove the server-side incident freeze.

## Actual target rollback preflight

- Production catalog role postgres, non-superuser, CREATEROLE. Three exact prerequisite migrations 20261124223400, 20261124223500 and 20261124223700 loaded from merged source; original numbered bytes unchanged.
- Ran one rollback-only transaction, 2-second lock timeout, 15-second statement timeout; no idle-in-transaction or lock waiters at entry. First run stopped on the original Git-derived admin_update_payment_rail body fingerprint. Confirmed transaction rolled back and migration history remained absent.
- Reused four exact installed body hashes already reviewed in R71/R75 as token-equivalent formatting/comment differences. No runtime SQL body edits or guessed hash substitutions. Ran all three prerequisites plus all 23 target-bound function owner/body/SECURITY DEFINER checks in one transaction. Returned R79_ROLLBACK_ONLY_23_TARGET_PREIMAGES_OK, revision=true, product_rails=true; ROLLBACK. The original R45 review-only stop remains unchanged.
- Confirmed afterward that revision function, product-rail confirmation, and all three history records remain absent. No secrets or customer data changed. This is a production-target DDL rehearsal of prerequisites, not the full payment/membership cutover or real provider test.
- Subsequent catalog probe: 2 idle-in-transaction Supavisor sessions held 531 AccessShareLocks, 14 on relevant payment relations; zero lock waiters. No kill/cancel or persistent DDL attempted. Keep source/migration history, Live credentials and current mode unchanged until full cutover.

## Next acceptance boundaries

1. Quiet target and exact forward cutover order. All migration source bytes, full target preimage/ACL, role isolation, membership/checkout guards and transaction rollback controls must pass. Do not indiscriminately replay 592 unmatched versions or silently change migration history.
2. Dedicated readiness issuer provisioning and independent approval of final migration bytes. No fabricated runtime attestation. Keep existing Vault as canonical source; no alternative secret store.
3. Restore original Spec 028 layout and actual revision-bound configuration writers after verified schema. Break credential onboarding deadlock with a separately reviewed setup-only capability that cannot activate unverified real-money payments; do not remove the global incident guard merely to display buttons.
4. Actual approved Sandbox credential injection via secure admin UI, real provider checkout/webhook/renewal evidence, secure owner-confirmed Live switch and all release checks; verify existing Lovable and custom-domain fingerprint plus authenticated screen.

T085–T090 remain open. No new production publish, no complete functional restoration claimed.

## Full production-target rehearsal (rolled back)

- Quiet window confirmed (zero idle transactions and lock waiters). Ran all three numbered prerequisites, temporary issuer role and history records, exact target-pinned R45 authority, checkout creation and R34 membership candidates in one transaction. Temporary rehearsal copy had target/transaction guard; original review-only SQL and numbered migration bytes were unchanged. First run failed on sandbox_exec INSERT on membership_charge_receipts_v2. Target pg_default_acl confirms postgres grants SELECT and INSERT to sandbox_exec on new public tables.
- Corrected both membership receipt tables and checkout receipt table: explicit sandbox_exec REVOKE ALL and effective table/column privilege postchecks. Repeated exact full rollback rehearsal, 230153-character SQL batch, 1-second lock timeout, 15-second statement timeout, 36/36 catalog dependency checks passed (no failed rows).
- Confirmed all transaction-local changes were rolled back; production authority, receipt tables, issuer and three prerequisite history records remain absent. No provider calls, secret values exposed, persisted customer data changes, or Live mode change.
- The existing R75 synthetic fixture missed postgres default ACLs; this production-target rehearsal is additional actual target compatibility evidence, not a permanent installation. It does not prove full provider, backup/restore, concurrency, independent review, or final numbered migration/issuer acceptance.
