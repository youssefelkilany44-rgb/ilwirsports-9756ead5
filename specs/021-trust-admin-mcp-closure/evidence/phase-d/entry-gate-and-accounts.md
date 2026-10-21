# Phase D — Entry gate G2 + QA account provisioning (2026-10-20)

Repo `D:/app/ilwirsports2/_codex_work/phase-c-0929` @ `fix/017-launch-blockers`. Live app
https://ilwirsports.app. Everything below is evidenced against the **live** database (read-only
`query_database` on Lovable project `30f83fcd-12f5-4c50-9ee3-df47d5332543` + audited ilwirsports
`admin_*` tools). Account credentials live in `D:/qa-auth/accounts.md` (outside the repo, never
committed) — this file records labels, ids and grants only.

## 1. Entry gate G2 — PASS

`select count(*) from supabase_migrations.schema_migrations where version between
'20261017090000' and '20261020090000'` = **15** (required: 15). The tracked versions:

| Version | Name |
| --- | --- |
| 20261017090000 | has_role_admin_superset |
| 20261017091000 | admin_aggregates_journey_audit |
| 20261017092000 | store_safe_delete_and_audit |
| 20261017093000 | reject_worship_analytics |
| 20261017094000 | store_delete_confirm |
| 20261017095000 | store_variants_confirm |
| 20261018100000 | store_product_images_confirm |
| 20261019100000 | store_variant_packages_confirm |
| 20261019120000 | claim_fcm_token ← the push fix D1 verified |
| 20261019130000 | payer_payment_rpcs |
| 20261019140000 | payer_receipt_ocr_rpcs |
| 20261019150000 | host_refund_ledger_rpc |
| 20261019160000 | set_my_badge_pin |
| 20261019170000 | atomic_payment_decision_rpcs |
| 20261020090000 | fix_store_overview_status_enum ← the live defect fixed per live-status-2026-10-20 |

**G4** (HitPay SANDBOX) remains an owner-side check: `resolveHitpayMode()` and the sandbox-checklist
page are server/env state; agents never touch keys or salts.

## 2. Accounts provisioned this session (real sign-up flow, no auth-admin API)

Created with `scripts/qa/create-qa-account.mjs` through the live `/login` Sign up tab — same
validation, consent capture and profile bootstrap as a real user — then onboarded through the real
wizard with `scripts/qa/complete-onboarding.mjs` (nothing written behind the UI):

| Label | Username | User id | Onboarded | Gender / phone | Purpose (lane) |
| --- | --- | --- | --- | --- | --- |
| `qa_store_mgr` | qa_store_mgr | `15e868ab-6df3-472a-8307-a1608f765c25` | yes | male / +60100000010 | store admin surface (D3) |
| `qa_buyer_pro` | qa_buyer_pro | `1b74a208-c978-46b0-ae6a-2db4133a723c` | yes | male / +60100000011 | Pro buyer journey (D2) |
| `qa_buyer_elite` | qa_buyer_elite | `dd663f86-63c0-4ef2-9aeb-4c49cfce6057` | yes | male / +60100000012 | Elite buyer journey (D2) |
| `qa_cohost` | qa_cohost | `4624bf15-2f9d-433b-8571-4b77a7a7eea2` | yes | male / +60100000013 | co-host flows (D5) |
| `qa_club_admin` | qa_club_admin | `bce67447-8f01-458e-a735-87623a062e64` | yes | male / +60100000014 | club admin (D8) |
| `qa_d13` | qa_d13 | `48e37e36-6fa4-4509-9765-ee46c2cf484c` | **no (deliberate)** | — / — | auth-lane throwaway (D13) |

## 3. Grants (audited, traced) — and proof the product reads them

| Grant | Row / trace | Live proof |
| --- | --- | --- |
| `store_manager` role for `qa_store_mgr` | `user_roles` `49d78cfa-70a1-4332-9533-d94b7452adcb`, trace `phase-d-grant-store-manager` | `has_role(user, 'store_manager') = true`, `has_role(user, 'admin') = false` — exactly the store-tools guard (`requireStaff` / `STORE_ROLES`), no admin leakage |
| Pro membership for `qa_buyer_pro` | `memberships` `bf7ae0a7-a585-4629-a8b2-351b057cf30e`, active 2026-10-19 → 2026-11-19, provider `manual`, `payment_mode: sandbox`, `provider_ref: phase-d-d2-buyer`, trace `phase-d-grant-buyer-pro` | `get_active_membership_tier = pro`, `user_membership_tier = pro` |
| Elite membership for `qa_buyer_elite` | `memberships` `f5585469-7ab4-4aac-aa05-01e676689c57`, active 2026-10-19 → 2026-11-19, same shape, trace `phase-d-grant-buyer-elite` | `get_active_membership_tier = elite`, `user_membership_tier = elite` |

Tier rows use the established manual/sandbox pattern (same as the pre-existing
`provider: manual, provider_ref: trial` QA rows). HitPay itself stays sandbox-only; no money path
was exercised — D2 exercises the paid paths itself.

## 4. Existing tiered accounts (no action taken)

`qa_wb_pro2` (`3cb87674`, pro, active to 2026-11-04), `qa_wb_elite` (`b0338f93`, elite, active to
2026-11-04) and `qa_wb_plus2` (`f822595d`, plus, active to 2026-11-04) already exist as clean
non-admin tiered buyers from the WB V4 round, but no minted auth states are held for them (their
credentials stay owner-side). The fresh `qa_buyer_*` accounts above cover the D2 matrix; the
`qa_wb_*` trio remains available if the owner shares credentials.

## 5. What is still owner-side

- G4 HitPay sandbox mode confirmation (env + sandbox-checklist page).
- Founder (`youssefelkilany44`) password — blocks browser-proving the host view of a session
  (D1 §5 records the source-verified PASS).
- Any production session creation (named approval) — so co-host/club-admin **rows** are granted
  in-lane when a host/club-owner performs the grant through the real UI (D5/D8), not pre-seeded.
