# Spec036 R75 — A102 canonical authenticated player JOIN, package receipt, and staff-mode release audit (2026-11-14 MYT)

## Owner annotations crosswalk (7 original + new 14 Nov screenshots)
1. Picker selection after team/role: 1H / 2H / FULL, host configured MYR, eligible Football/Futsal; data choice persists in `session_split_halves_bookings`.
2. Modal, 320/375 mobile: existing pitch/position and scrollable Confirm remain intact.
3. Team pitch/bench authorized package badges, no anonymous roster UUIDs or exact H1/H2/H3 placement invented.
4. A single host-owned static DuitNow QR scanned once on server; exact player MYR value from tier snapshot, NOT QR amount/duplicate QR per player. Enforce immutable host QR bytes.
5. Payment sheet: booking not equal to payment verified; QR attendance pass only after host approval/venue confirmation.
6. Host payment console/OCR: each player 1H / 2H / FULL and `expected_amount_cents` read from immutable booking; receipt forensic mismatch compared to that amount, legacy flat rate unchanged.
7. Public lineup and WhatsApp: mode ON packages/actual authorized names and roles; mode OFF copy remains unchanged; host confirms specific H1/H2/H3 rotation.
8. New screenshots #1/#2 (clubs) fixed separately as R74, no overlap with A102 money changes.
9. Staff controls: `split_halves_hosting` separate admin/staff-lens flag, default OFF and excluded from bulk switches. Host new-session mode defaults OFF individually. Host may turn mode ON/OFF in unused future session; once non-host participation or payment exists, prices/selection must lock, with no hidden backwards fee repricing. Staff disablement hides new hosts without erasing paid bookings.
10. New screenshot /sessions/abb1... displays normal MYR5 QR; not proof of A102 split session, do not edit live owner bookings for demonstration.

## Phase A: exact authorization defect
Base migration `20261113194000` created atomic `join_session_split_halves` and `join_and_claim_split_halves_spot` wrappers, checked `auth.uid()`, locked session/config, called the canonical join/lineup functions and immutable amount snapshot, but revoked raw JWT access along with insecure CREATE/EDIT to stop host QR bypass.
Attestation migration `20261113230000` safely binds CREATE/EDIT to short-lived, private server QR pixel hashes, request/user/price equality and restrictive storage no-overwrite policies. However, it left *player JOIN* revoked even though JOIN never sets QR, price or another user's package. Server `joinSession` called this revoked RPC and would fail once released.

## Phase B: minimally scoped privilege correction
- After CREATE/EDIT attestation and QR object lock are established, grant `EXECUTE` to `authenticated` on the **two player JOIN RPCs only**. Do not grant to `anon`, `PUBLIC`, or to any unverified host CREATE/EDIT RPC.
- Existing SQL validates own `auth.uid()`, scheduled session/capacity from canonical RPC, allowed tier and locked price, no reselling after selection. It also rejects a non-mode session, kicked player and invalid tier.
- **No compile flag change, no live migration, no payment/host session mutation.** Owner-controlled staff release availability and per-session default OFF remain unchanged.
- If per-H1/H2/H3 assignment is needed, introduce a separate race-safe per-segment schema/occupancy before any *automatic* assignment promise. Current package means quantity only.

## Phase C: verification / remaining gates
- Disposable PGlite loads both proposed migrations and tests AUTH vs ANON execute, canonical JWT-role JOIN and immutable 1H price, payer/roster privacy, no legacy joins, no fee/QR tampering, special storage policies, QR replay/expiry and attempted bypass.
- 31/31 focused cases across 4 suites PASS including authenticated-role actual SQL call; static diff review and full TypeScript remain to verify after final edits.
- Full repeatable real Supabase Storage RLS, signed QR and two-account 320/375/491px host/player QA; staff flag toggles; paid/free/bench/waitlist/onboarding; OCR amount and console moderation; duplicate receipts/refunds; audit logging. Phase D must not assert verified until these pass.
