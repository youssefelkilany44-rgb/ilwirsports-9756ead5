# Spec036 R78 — 2026-11-14 auth preview concurrency and QA-account acceptance

## Red/green source diagnosis
- After PR43/PR50 merge, Lovable bot advanced GitHub main to 893efc80cce4eb78031b1305e978d61850535d55. Keep its WASM dynamic import, generated types, package/lock and version metadata changes.
- The bot dropped the per-key revision checks in src/integrations/supabase/previewAuthStorage.ts. Existing preview-auth-storage-race.test.ts failed 3 of 5 cases: late read after logout, late tombstone after login and A-B-A stale set reply.
- R78 restores only the previously reviewed previewAuthStorage.ts from trusted 87464fae31571cb1bb3046cbd183ee1f19974b4a. Repeat isolated regression PASS 5/5.
- Three-file broad test run surfaced unrelated 021-ci-guard-markers baseline expectation and 022-c2-external-links findings; 2 worker timeout errors. These are tracked OPEN, not claimed green.

## Split-Halves Phase D release facts
- PR43 and R77 PR50 are merged. Lovable latest source included PR50 then bot main 893efc80c. Both public domains still responded with old x-deployment-id psr2.9222e8e0-7553-4912-af2e-8a9673f3bdc7 in independent checks.
- Real configuration database installed; staff feature split_halves_hosting missing/OFF, zero split config/bookings/attestations. No new production payments from tests. Lovable deploy accepted, not yet proven live; auth UI tests require a fresh matching deployment first.

## QA account cleanup, audit and safe retention
- auth.users total 161; broad QA indicators 64; explicit QA/test email token 61; 41 stale >30 days and no identified core session host/join/payment/elevated role activity. These are candidates, not deletion-authorized identities.
- 107 database FKs reference auth.users (59 CASCADE, 33 SET NULL, 15 RESTRICT/NO ACTION), plus Storage ownership may block removal. Never blindly delete candidates or discard payment/attendance history.
- Two vault-backed reusable QA identities authenticate HTTP200: qa-admin user+admin; qa-member user. Both were erroneously marked account_kind real. Through audited two-stage admin_user_action both were classified test; DB readback preserved 2/2 user rows. QA member has historical payment rows: do not delete.
- Dedicated admin_qa_data_cleanup preview failed read_failed; no QA content was archived or deleted.

## Still OPEN
- Full protected 8GB pre-push guard, GitHub PR merge and exact source/Lovable deployment parity for R78.
- Authenticated QA admin/member browser checks at mobile 320/375/491 after new deployment; staff OFF then owner-controlled ON, free 1H/2H/FULL no QR, all-paid tier amount with unchanged host QR/OCR/Pay at Venue, real payment host moderation, lineup and legacy parity.
- Individual stale QA account deletion only after all related data/Storage/session/roles checks and auditable retained-account shortlist, not by regex.
- Investigate unrelated 021/022 legacy test failures and slow Vitest worker pool separately.