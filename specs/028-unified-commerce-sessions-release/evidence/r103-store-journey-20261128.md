# R103 - checkout, digital locker, and customer orders

Owner annotations, 2026-11-28. Source baseline R102 b78c91a2f. The original order #1CC286F8 was abandoned with a released reservation and no payment attempt or payment row. Do not delete or reactivate it.

## Implementation
- Recover the same checkout automatically from actor/guest-bound historical proof and an authoritative disposition; only verified closed-unpaid attempts are retired automatically. Completed member attempts route to the existing receipt, guest completion never initiates a new payment. Original payable requests created by v2 can be reconstructed from a private, short-lived server copy; removed when the order leaves pending/releases its reservation. Older payable receipts without the original body keep exact-request verification as a fallback.
- Separate optional rewards from digital ownership. Missing receipt RPC plus verified no issued grant is a genuine no-reward state; unknown failures are not interpreted as absence. Customer panels render only a verified issued reward. Existing downloads remain independently authorized.
- Own-account change hints, RLS, private actor/revision query keys, revalidation on notification/reconnect/focus. No periodic member receipt polling. Guest token receipts retain foreground-only pending-payment status reads. Existing verified list data stays visible while revalidating; do not show raw server errors.
- No changes to payment mode, payment credentials, price authority, real stock, orders or granted entitlements. Sandbox Store readiness remains R102 scoped; full environment parity across membership, competition, manual rails and simulated digital/physical fulfillment is not proven.

## Verification
- 110/110 focused unit/render tests in 11 files; 24/24 existing polling/structural regression checks in two additional files.
- Native rollback rehearsals against the production database: exact abandoned receipt disposition and wrong actor rejection; synthetic guest creation/reservation/recovery, wrong secret rejection, attempt/ledger replay, sandbox settlement, expired resume cleanup and isolation; own-account change hint emission and cross-account RLS. No real provider charge or permanent test data.
- Typecheck at initial implementation snapshot returned 0; final typecheck and deployment verification are separate release gates.
- No claim of exhaustive real-browser, provider settlement, or all product/persona acceptance. Older R102 membership failures remain unresolved.
