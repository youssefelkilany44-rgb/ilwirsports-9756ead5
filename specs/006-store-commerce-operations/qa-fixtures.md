# QA Fixture Plan — 006

**Why this exists.** The 2026-09-02 TestSprite run returned 25 passed, 4 failed, 9 blocked. Only
two of the non-passes were product defects (S-C12, S-C13). The rest were **fixture and state
failures**: no stable catalog item, no seeded admin order, no Free/Pro/Elite accounts, no eligible
promo codes, and a payment rail the suite expected to be on.

A blocked check is not evidence the flow works. Until these fixtures exist, re-running the suite
mostly re-measures the absence of data, and every rerun costs credits for that non-answer.

**Hard constraints.** HitPay stays in sandbox. No live keys, no real charge, no secret in any
output. **No production catalog data is created, renamed or mutated by any fixture.** Fixtures are
additive and identifiable, and every one of them is removable.

---

## 1. Isolation rule

Every fixture carries a marker that makes it unmistakable in the admin UI and trivially selectable
in SQL. Nothing relies on a human remembering which row was a test.

| Kind | Marker |
|---|---|
| Product | slug prefix `qa-` |
| Promo code | code prefix `QA-` |
| Account | address on a QA-only domain, never a real customer inbox |
| Order | created only from the above, and stamped by the existing payment-mode stamp as sandbox |

A fixture must never be the product the storefront features, and must never be reachable from a
customer-facing collection.

## 2. Fixtures required

### F1 — stable physical product
One physical product, `qa-test-kit`, with at least two size variants and non-zero stock on each.
It exists so shipping, variant selection and reservation have a target that does not move when the
real catalog is edited. **Unblocks:** physical shipping checks, variant controls, reservation
proof (S-C02).

### F2 — seeded admin orders
One order in each of `pending`, `paid`, and `packed`, built from F1, owned by F3 accounts.
The `paid` one is what S-A01 (Mark Packed) is reproduced against — a real customer order must
never be used for that. **Unblocks:** admin order list and detail, Mark Packed, shipping/tracking,
notes, cancellation, timeline.

### F3 — tier accounts
Four accounts: Free, Pro, Elite, and one never-purchased account reserved for the
first-purchase welcome discount (S-C13r). The last one is single-use by definition — once it has a
paid order the welcome discount can never be observed on it again, so it needs a documented reset
or a rotating address.
**Unblocks:** tier discount checks, the Free "no member discount" check, S-C13r.

> Account creation and any password entry are **owner actions**. This plan specifies what is
> needed; it does not create credentials and no agent enters one.

### F4 — promo codes
Four `QA-` codes covering every branch `resolveDiscountCode` can take:

| Code | Kind | Purpose |
|---|---|---|
| `QA-PCT10` | percent | happy path, and the percent-vs-member-tier precedence rule |
| `QA-AMT20` | amount | the branch guests could not reach before S-C12 |
| `QA-FREESHIP` | free_shipping | shipping waiver, and its interaction with member free shipping |
| `QA-EXPIRED` | any, `ends_at` in the past | **negative control** — a suite that cannot fail is not testing |

Add `QA-MINSUB` with a `min_subtotal_cents` above F1's price if S-C12r's threshold control needs
its own row.

### F5 — payment-safe route
Sandbox HitPay only, driven to the handoff and no further. No fixture flow completes a real
payment. Where a `paid` order is needed, it is seeded directly (F2) rather than purchased.

## 3. The DuitNow mismatch is not a defect

One TestSprite failure expects DuitNow at the payment step. DuitNow is an **optional manual method,
admin-gated and off by default**, and `Checkout.tsx` deliberately forces HitPay when it is off so
nothing strands on an unavailable rail. Either enable it for the fixture run or amend the check.
Do not "fix" the app to satisfy it.

## 4. What TestSprite cannot answer

The Web Vitals check (LCP/CLS/TTI) is `blocked` because the harness does not measure them, and no
fixture changes that. Measure performance with Lighthouse or a Chrome trace instead, and stop
paying credits for that row.

## 5. Sequencing

1. Owner creates F3 accounts and F4 codes (credential-bearing steps).
2. Agent 2 seeds F1 and F2 additively, recording every inserted id for teardown.
3. Agent 1 runs S-C12r and S-C13r against them.
4. Only then, targeted TestSprite reruns — payment, promo, physical shipping, admin orders —
   never the broad suite, and only for journeys a human has already walked.
5. Teardown: delete by marker, and confirm the production catalog is byte-identical to before.

## 6. Open owner decisions

- Which environment do fixtures live in — production behind markers, or a separate project? This
  plan assumes production-with-markers because the deployed build is what TestSprite tests, but a
  separate project is safer and changes step 5.
- Is a rotating address acceptable for the single-use first-purchase account, or should the
  welcome-discount guard be resettable for QA?
