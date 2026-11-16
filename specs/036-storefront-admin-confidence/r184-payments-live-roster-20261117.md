# Spec036 R184 — A196/A197 joined lifecycle controls active host payment queue (17 Nov 2026 MYT)

## Owner evidence
Seven new screenshots A191–A197: this slice addresses **A196** (Muhtadi joined but not listed) and **A197** (Khyou departed but still in pending review) for session `abb1befa-56cc-45e1-8393-2f95e527784f`. Golden A191–A195 tracked separately; existing A001–A190 remain unchanged.

## Production read-only verification
- Session is paid MYR 5, public, Golden auto-pick, Nov 18 2026 9pm MYT start.
- `session_participants`: Muhtadi Usama joined/active without `participant_payments` record; Khyou left/active moderation but still has historical `participant_payments.status=pending, method=venue`; two other active players have approved payment rows; host also joined. This explains both screenshots exactly.
- Production `session_participants_host` is host-scoped and includes `status` and moderation fields; `session_participants` and `payment_audit_logs` are Realtime-published; `participant_payments` is NOT published. Existing client listener subscribed to an inert table.

## Implementation and safety
1. Host-only `listSessionPayments` now includes live participant `status` from existing host-scoped view, fails closed if it cannot determine roster status; no false active fallback for an absent membership row.
2. Pure `partitionSessionPaymentRows` treats joined/attended, not blocked/removed, as actionable. Left/waitlist/kicked/unknown payment rows go into read-only collapsed **Departed/inactive payment history** with historical status. They are excluded from **All/Pending** active badges and active approval buttons; original rows/audit remain in the database.
3. Existing host-only `listJoinedParticipants` runs when the console opens. Paid-session joined players without a payment row (excluding the host) get a clearly non-approvable **Joined · no payment submitted** roster card, NOT a synthetic payment, fake receipt, or claimed paid status.
4. Server `decidePayment` and `confirmVenuePayment` pre-check joined/attended and active moderation before acting. Deep links/calls cannot approve a left player's retained pending receipt through these app endpoints; underlying RPC remains authoritative. No production person/payment/roster row was modified.
5. Client uses published `session_participants` and `payment_audit_logs` events to invalidate active console/roster queries, removes inert payment-table listener; 15s fallback plus focus/online wake. Does not claim guaranteed instant cross-device reception (and queued payer method-change that lacks audit may need fallback).

## QA
- [x] Five suites / 21 focused checks PASS (new roster truth + existing payment console and auth-race). Source/provider read-only evidence above.
- [ ] Full protected 8GB TypeScript, pre-push code review/guard, reviewed PR merged on latest main, exact Lovable import and `x-deployment-id` confirmed.
- [ ] Authorized host/browser visual acceptance: All/Pending count 2 approved and 0 pending, Muhtadi shown under no-submission, Khyou only under history; test leave/rejoin, pending venue → host approval, upload receipt, free vs paid, blocked and attendee edge cases.
- [ ] Audit cancellation/refund semantics on leave require separate payment lifecycle policy and backend tests; **do not delete audit rows**, auto-refund payments or claim stale financial entries are settled.

Research: Supabase Postgres Changes requires publication/RLS and recommends filtered events for scalability (https://supabase.com/docs/guides/realtime/postgres-changes). Source truth is session_participants for roster, participant_payments for attempt history.
