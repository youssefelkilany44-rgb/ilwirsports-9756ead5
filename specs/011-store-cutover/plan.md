# Plan: Store Cutover

This supplies the missing plan for existing Spec 011. It does not establish
that previously checked tasks have runtime proof.

## Architecture

Preserve TanStack Start, React, Supabase/PostgreSQL and the existing HitPay
adapter. Spec 006 owns commerce implementation. Its
`commerce-kernel-release.md` amendment supplies the pricing integration and
legacy-order compatibility contract. Spec 011 verifies the published result.

## Dependency Order

1. US-1 / T008-T012, T022: prove authoritative money parity, including guest,
   member, mixed digital/physical, welcome and volume baskets. Refuse missing
   totals; compare quote, order, payment request, ledger and receipt.
2. US-2 / T001-T007: verify signature paths, safe configuration, rejection,
   deduplication and a fresh sandbox delivery on a pinned deployed SHA.
   Historical paid rows and manually changed statuses do not close T007.
3. US-3 / T013-T017: operate a disposable draft through product validation,
   media, variants, preview and owner-approved publishing; buy in sandbox.
4. US-4 / T018-T023: operate real promotion types and negative controls.
   Record the money effect, not just the presence of an offer row.
5. US-5 / T024-T027: prove one-time sends, working unsubscribe, transactional
   separation and honest email-health states. No unsolicited real marketing.
6. US-6 / T028-T031: inventory actual admin Store routes; exercise every
   control and five states, correlate actions with audit rows and reload.
7. US-7 / T032-T035: write and execute the sandbox runbook, distinguish
   payment modes and keep live key/real purchase actions owner-only.

## Gates

Run narrow production-code tests during implementation, then typecheck and
production build. Use real browser flows at 320/360/375/390/430px, tablet and
desktop. Run TestSprite only against a reachable deployed revision, inspect
failure artifacts, and identify fixture/environment blocks separately.

For final green require every launch-critical requirement, including retries,
webhook replay, reservation release, paid-order sweeper protection and one
fresh September sandbox ledger row. FCM on a closed device needs physical
device evidence. No screenshot, HTTP 200, checked box or full unit suite alone
can replace any of these effects.

## Rollback

Keep sandbox selected. Approve migrations and publication separately. If a
money invariant fails, stop new payment attempts and preserve existing orders,
provider references and ledger history. Roll back code only with schema
compatibility verified; never repair a test by directly marking an order paid.
