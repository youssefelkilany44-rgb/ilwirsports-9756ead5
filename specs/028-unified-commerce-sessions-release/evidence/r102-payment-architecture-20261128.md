# R102 — Spec 028 payment architecture recovery (2026-11-28)

Compared main to November 23 reference 0cc1daab3. The production R89/R92 readiness RPC deliberately masked all runtime readiness and returned accepting_new_payments=false independently of the configured rails; R101 fixed order creation but not this separate payment gate. Owner screenshot order 1cc286f8 was pending Sandbox, RM33.25, no payment attempt or ledger entry at inspection.

## Changes

- FR-028-111: remove remaining fixed payment administration queries (20/30/60s), use order/payment/public-method events, focus/reconnect and explicit recovery; remove clock-driven admin telemetry rerenders. Unrelated session polling is not modified.
- Read actual scoped runtime readiness separately from admin configuration. Explicit acceptance_domains is validated by public and server resolvers, and manual rails are not simulated bank transfers.
- Native migration 20261128140000 preserves existing control authority and exact function preimages. Restores only Store HitPay Sandbox when a service-owner release switch is enabled after matching build verification. Live, standalone membership/boost/competition and manual payment paths remain held. No actual provider credentials changed.
- New sandbox attempt marker, exact existing payment ledger fences, release inventory reservations (no stock decrement), release discount/welcome/gift holds, block real shipment/refund transitions, suppress real delivery jobs, entitlements, XP grants, sales messages and live analytics. Historical unmarked order rows are not rewritten.
- Sandbox receipt copy distinguishes test payments and does not offer real delivery or account activation. Free claims remain distinct.

## Evidence

- 35/35 scoped authority/configuration tests; 18/18 payment admin no-poll and existing refresh tests (overlap).
- Initial TypeScript noEmit exit 0 before the subsequent settlement/receipt amendments.
- Exact migration rollback rehearsal passed runtime-scope checks. Synthetic guest checkout/reservation/payment-attempt/idempotent replay/settlement rollback passed; stock unchanged, reservation released, no delivery jobs/entitlements/welcome block, packing blocked. No provider POST or real payment.
- Wider run showed 10 unresolved S019 recurring-membership binding/cancellation assertions; this release intentionally does not reopen membership billing. No claim of full Spec028 completion or full provider settlement/browser acceptance.
- Deploy migration with release disabled; only enable Store Sandbox after exact live fingerprint and final verification. Record actual activation separately.
