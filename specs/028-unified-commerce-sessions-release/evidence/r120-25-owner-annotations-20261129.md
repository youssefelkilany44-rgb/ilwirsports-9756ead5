# R120 — Owner annotations and store launch acceptance (29 November 2026 MYT)

Base: db3933076a8676a2842f078b02b389f21ac6b52d (R118 + R119).
Scope: 25 owner annotations (R115 seven + R119 seven + R120 eleven). Preserve originals; no duplicate IDs. The two permission-error screenshots are cross-cutting P0 evidence, not additional numbered annotations.

## Previous fourteen (retain exact canonical sources)
[R115 source](r115-seven-owner-annotations-20261128.md) and [R119 source](r119-seven-owner-annotations-20261129.md).

| ID | Requirement | Current acceptance |
|---|---|---|
| R115-01 | Exact checkout recovery and duplicate-charge protection | Prior source work; browser/provider verification outstanding |
| R115-02 | Remove shopping distractions; conversion | Partial; measured conversion not established |
| R115-03 | Secure checkout loading and authoritative quote | Prior source work; journey verification outstanding |
| R115-04 | Exact merchant counts, mode separation and realtime | Partial |
| R115-05 | Merchant communication and self-support separation | Partial |
| R115-06 | Mobile order list, all buyer types, free orders and tracking | Partial |
| R115-07 | Product-aware quick actions and shared transitions | Partial |
| R119-01 | Kindle-inspired safe digital reader, downloads and MCP | Open |
| R119-02 | Responsive cart overlap | Prior deployed source; full viewport QA pending |
| R119-03 | Rewards/XP, tier progress, 15% reward eligibility | Open |
| R119-04 | Gateway-neutral captured/refunded/net revenue by currency and mode | Partial |
| R119-05 | Mark Packed and staff-only physical readiness | Partial; R120 database ACL fix candidate |
| R119-06 | Manufacturing worksheet for applicable tracked physical items | Prior deployed source; full acceptance pending |
| R119-07 | Realtime full order details | Prior deployed source; two-client acceptance pending |

## Eleven new owner annotations
| ID | Requirement and testable acceptance | State |
|---|---|---|
| R120-01 | Explain items, inspection and stock recovery in simple language. Physical vs digital vs mixed vs personalized vs license vs competition: show appropriate details, no irrelevant inspection controls; server entitlement/ownership and mobile QA. | OPEN |
| R120-02 | Provider and actual instrument/method when supplied (card, supported wallet, manual DuitNow QR, WhatsApp-assisted); show reference, currency, amount, state, mode truth without exposing secrets. Verify signed HitPay callbacks and reconciliation, duplicate/out-of-order events, Sandbox/Live separation and realtime. Unknown method stays unknown. | OPEN |
| R120-03 | Explain internal notes. Authorized staff create/read, persist and sync; private notes never leak to buyer. | OPEN |
| R120-04 | Replace personal mailto with in-app subject/body editor, editable AI draft, existing verified ILWIR system sender and brand/logo, order context, preview and explicit send; idempotent audited send, delivery history, safe QA inbox only. | OPEN |
| R120-05 | Show original customer-selected shipping automatically, allow safe authorized edits with audit and visible distinction from immutable paid shipping quote; never silently change captured amount. | OPEN |
| R120-06 | Mark Packed, Lock Production, Cancel, Refund and downstream tracking transitions work, no permission error; verified state/stock/payment/notification transitions and admin/customer realtime. | ACL candidate tested; other acceptance OPEN |
| R120-07 | Explain competition registration recovery plainly and show only for eligible competition orders requiring recovery; no duplicate registrations or charge. | OPEN |
| R120-08 | Explain license-code allocation retry plainly, show only for eligible license orders; no duplicate code allocation or charge, secure entitlement. | OPEN |
| R120-09 | Premium mobile-first actions layout, plain language consequences, conditional controls, accessible focus and touch targets. | OPEN |
| R120-10 | Refresh status actually refetches; loading, result, last checked, error and retry, visible feedback. | OPEN |
| R120-11 | Order email history and automatic update; distinguish suppressed, queued, provider accepted, delivered, bounced and failed only from evidence. | OPEN |

## P0 permission regression — actual root cause and source correction
- Owner screenshots: permission denied for function store_checkout_mode_matches_v1 on admin order actions.
- Read-only production pg_proc ACL query: guard_commerce_quote is SECURITY INVOKER, store_checkout_mode_matches_v1(uuid,text,text) is SECURITY DEFINER owned by postgres, its ACL has only postgres=X/postgres, and service_role/authenticated/anon EXECUTE are false. Active zz_commerce_quote_guard runs BEFORE INSERT OR UPDATE on public.orders.
- The original isolated tests simulated request JWT role while retaining the database owner role; they missed the effective SQL role. Two new tests failed before repair: exact permission denied under SET ROLE service_role and missing service EXECUTE.
- New forward migration 20261128210500_spec028_checkout_mode_helper_service_acl.sql grants only service_role, explicitly retains public/anon/authenticated denial. No checkout mode logic, financial rows, provider credentials, RLS or customer records changed by source patch.
- Green focused regression: 41/41 in four suites including R112 checkout continuity and admin status/CAS/notification chains; both sandbox/live fixture statuses can progress paid -> packed, original amount and mode remain immutable, anonymous/authenticated/sandbox_exec helper access remains denied in isolated PostgreSQL.
- Exact target migration preflight, protected guard, merge, deployment and live QA are separate gates. Do not mark P0 closed until production acceptance.

## Five real-customer journeys — independent Dot QA lane
Guest, newly registered free member, and each of the three actual membership tiers. Separate browser contexts; actual signup/email verification and eligible sandbox-only fixture orders. Test physical, personalized, digital, mixed, license, competition, reward/free orders; mobile widths 320/375/390/560/tablet/desktop; slow and interrupted connections, double clicks, recovery and concurrent stock; exact pricing, shipping, provider settlement, order receipt, tracking, cancellation/refund/restocking. Two simultaneous customer/admin contexts for realtime with unrelated-user negative control. Verify actual Sandbox mode and test fixture identity before any mutation. No live payment activation, real charges, external real messages or real shipment. Preserve immutable audit/financial receipts during safe cleanup. All five remain UNVERIFIED in this checkpoint.

## Release criteria
No unrestricted grants, force push, bypassed pre-push guard, stale Lovable publication or competing worktree changes. Independently verify mode isolation, exact source and live fingerprint; sandbox success does not prove live provider settlement. Persistent MCP issuer/resource binding remains an independent gate. Record actual pass/fail evidence rather than inferring production readiness from source.
