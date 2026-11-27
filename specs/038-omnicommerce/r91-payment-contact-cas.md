# R91: Payment recovery ? stale administration edits and active drafts

Scope: owner payment-control annotations, Spec 028 domain/rail architecture, Spec 038 task follow-up.

## Verified in this candidate

- The original ManualRailsCard effect replaced typed WhatsApp and DuitNow values on each server-provided settings refresh. Two component tests failed on that behavior before the fix, then passed after preserving locally edited fields while refreshing untouched fields.
- An edited contact value can become stale after an external configuration change. The editor now preserves the draft, blocks submission, and offers **Use latest details** without a page reload.
- The server requires a client-observed 32-character configuration revision. Its revision-bound admin_update_whatsapp_duitnow_v2 function takes an advisory transaction lock and a row lock, validates administrator authority and the configuration revision, and delegates to the verified QR-preserving legacy writer. The SQL candidate revokes direct service-role execution of the old unversioned contact mutation. This prevents stale writes even when a realtime event arrives late.
- The isolated PostgreSQL PGlite fixture proves stale and unauthorized mutations do not update the saved phone and matching-revision writes succeed.
- Fresh 14-suite payment regression run: 115/115 passed. Fresh R91 review-only production-schema rehearsal: all 3 provider configuration flags true, customer acceptance all false; subsequent production read confirms all new RPCs absent and Sandbox/Live metadata unchanged.

## Still required before production

- The 1,700+ line R89/R91 payment authority SQL is intentionally review-only, not a numbered migration; do not bypass its stop block for production. The rehearsal deliberately replaced that block in memory and finished with ROLLBACK.
- Review payment readiness and paid-product/guest checkout behavior, membership renewal and historical payment reconciliation, QR activation/removal, live provider credentials, webhooks, duplicate requests, fraud safeguards and delivery flows. These are **not** certified by this contact edit fix.
- Complete the repo's protected validation gate, independent code review, reviewed SQL cutover/migration version, staging acceptance, controlled production apply, merge and confirmed Lovable deployment. Never activate Live or take real money until provider confirmation and the owner activation phrase are verified.
- No production database changes or published site changes from R91 as of this report.
