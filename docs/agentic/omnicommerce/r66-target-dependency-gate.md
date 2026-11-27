# R66 target dependency release gate (draft, not authorization)

This gate supplements the existing offline checks. It checks the **actual target catalog** rather than file names. Run before a full release publish using the direct Lovable connector only. It never applies SQL or invokes payment RPCs.

1. Review the exact release SHA, target project ID, function signatures, effective role access, and approved forward versions. The three review-only lanes currently block by design. Do not change the blockers without approved migrations and native rehearsal evidence.
2. Run `node scripts/verify-r66-target-dependencies.mjs --sql`, send the exact SELECT via the Lovable connector to the specified target, and retain its actual rows (not manually invented PASS values). Obtain the hash using `--hash`. Capture JSON with project_id, release_sha, query_sha256, checked_at (UTC receipt time), rows. The gate verifies receipt completeness, not a cryptographic attestation from Lovable.
3. Run `node scripts/verify-r66-target-dependencies.mjs --check <receipt.json>` from the exact release checkout. Any nonzero exit, connector failure, or stale receipt blocks the release.
4. Also require exact recorded migration bytes/receipt verification, full build/typecheck/lint, independent review, isolated PG17 role graph and native checkout/membership/payment rehearsal, HitPay sandbox/MCP OAuth evidence, and rollback/cutover readiness. This minimum catalog inventory is **not** proof of behavior or a complete migration verifier.
5. Only publish after all gates pass. This script does not intercept Lovable's manual Publish button. Emergency read-only incident mitigation is a separately reviewed, explicitly bounded exception; never use it to enable payment writes or claim complete release.

No production secrets, customer data, SQL mutation, or provider calls are needed for this preflight.
