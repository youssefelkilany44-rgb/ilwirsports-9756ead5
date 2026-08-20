# Constitution: Admin Order Management

## Project Principles

1. **Simple beats complex.** This is a small sports store, not Shopify Enterprise. Every feature must pass the "would a single owner-operator actually use this?" test.
2. **Payment status ≠ fulfillment status.** Always separate "has the customer paid?" from "is the order being processed?" — the two are independent concerns.
3. **Digital products auto-complete.** XP power-ups deliver instantly on payment. No manual fulfillment step.
4. **Physical products need hands.** A human must confirm, pack, ship, and mark delivered. The admin UI must make this fast.
5. **DuitNow requires manual verification.** HitPay auto-confirms via webhook. DuitNow transfers need the admin to check their bank and confirm.
6. **Notifications are mandatory.** Every status change that affects the customer must send an in-app notification + push. Email is stretch.
7. **RLS stays intact.** Admin mutations use `assertStaff`. Customer reads use `user_id = auth.uid()`. No broad `USING(true)`.
8. **Audit trail for every status change.** `store_audit_log` must record who changed what, when.
9. **No over-engineering.** Skip: bulk actions, partial refunds, return/exchange workflow, fraud detection, multi-currency. Add later if needed.
10. **Mobile-first.** Admin will manage orders from their phone. The UI must work on a 375px screen.

## Tech Standards

- TanStack Start + React + Supabase (existing stack)
- Server functions via `createServerFn` (existing pattern)
- HitPay sandbox until explicit live authorization
- vitest for unit tests, TestSprite for E2E
- Never commit secrets, never expose PII

## Testing Policy

- Every new server function gets a unit test
- Every new UI component gets a render test
- TestSprite E2E tests cover: guest checkout, member checkout (all tiers), admin order management, order status transitions
- tsc must be clean before commit
