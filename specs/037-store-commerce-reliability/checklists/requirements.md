# Spec 037 — Requirements & release checklist

## Specification quality
- [x] User pain points mapped to explicit FR-037-01…18 and task IDs.
- [x] Existing Spec 035/036 and evidence preserved; historical annotation counts not presumed current.
- [x] Read-only R0 source/DB/tool/version audit recorded.
- [x] Real and synthetic/sandbox inventory/order distinctions stated explicitly.
- [x] Every P0 has a testable acceptance criterion.
- [ ] Independent finance/security reviewer signs off order-classification and HitPay changes before implementation.
- [ ] Confirm a real-world physical stock receipt before approved 30-SKU quantity update.
- [ ] Confirm exact checkout promo/combine/return rules against existing backend.
- [ ] Confirm release UX preserves draft privacy and rollback when removing top button.

## Implementation/release
- [x] 037-01 inventory source fix implemented in isolated branch and 8/8 focused tests passing.
- [x] 037-01 diff review `scripts/review-diff.cjs` reported zero findings (before docs staging).
- [x] Standalone full TypeScript `tsc --noEmit` passed exit 0; 8/8 focused tests; 0 diff review findings.
- [x] Protected pre-push guard OK for 037-01 and 037-06 (separate from standalone checks).
- [ ] 037-02 high-risk migration pre-push guard and independent security acceptance.
- [x] 037-01 and 037-06 non-force fast-forward pushes to GitHub main; no hook bypass.
- [ ] 037-02 source and migration remain unmerged; production data unchanged.
- [x] 037-01 GitHub main/Lovable source SHA 2aa7bc1de matching; production deployment x-deployment-id f336b451-5a64-4542-8eb5-42e7b1947997 is live; 4-width public Chrome smoke HTTP 200 no pageerrors/overflow.
- [ ] Authenticated admin inventory KPI and catalog publication controls E2E remain unverified, despite 037-06 deployment ID eec4a56d-f3c4-41b8-ba56-7be9b90f39cf now live.
- [ ] Admin 037-01 KPI vs live SQL: expected physical on-hand 190, live sellable 0 until inventory is corrected; mobile 320/375/493 + desktop.
- [ ] End-to-end order 62128B1B must show entitlement rather than packing, without mutating sandbox receipt.
- [ ] Promo/checkout/shipping provider tests use disposable sandbox only.
- [ ] Merchant API/feed change receipts and MCP read role claims independently verified.
- [ ] All 18 tasks have explicit status and unambiguous next action in tasks.md.

No task is `LIVE_ACCEPTED` until both source/release identity and relevant live behavior are proven.

## Current 037-02 safety hold (2026-11-23)
- [x] Read-only SQL establishes 30 entitlement-only historical orders and 82 product-item orders, with #62128B1B sandbox paid Flex League.
- [x] Local route/MCP/server guards and staff UI implemented; 40/40 latest focused tests passed including 10/10 disposable PostgreSQL trigger tests after final security hardening.
- [x] Standalone full TypeScript passed with exit 0. Automated diff review finds no syntax/static findings.
- [x] Two independent read-only code reviews completed; high-risk issues recorded in evidence.md, not approved.
- [x] Eliminate product_kind/product_id invalidation by blocking every competition-linked parcel path, including mixed physical baskets (0 currently in production). Force a parent order row version on entitlement INSERT for REPEATABLE READ serialization; read-only live DB confirms postgres BYPASSRLS and existing service-role-only entitlement writes. 10 disposable PostgreSQL tests pass; live concurrent and authenticated acceptance remain separate after release.
- [x] Independent R5 read-only security re-review passed on 2026-11-23: no concrete P0/P1 blocker in final AFTER UPDATE + serialized entitlement insertion SQL. Production migration still requires guarded release verification.
- [ ] Real authenticated staff QA for paid sandbox Flex receipt and no packing controls; no real charge/refund.
