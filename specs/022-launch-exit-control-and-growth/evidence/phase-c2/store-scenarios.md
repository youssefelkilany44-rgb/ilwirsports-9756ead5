# C2-06 — store scenario walk-through

**Evidence class: SOURCE_READY / LOCAL_TESTED.** No live mutation was performed, no
order was placed, no payment was taken. Nothing here is proof of production behaviour.

**Method.** Each row was checked by reading the code path and running the named test
file with the managed Node (`22.22.2-6`) and `node_modules/vitest/vitest.mjs`. Where a
row says "not re-run in this session", the test exists and covers the row but I did not
execute it here, so the row is a source reading, not a measurement.

## The one thing this task actually changed

`auditProductMutation` never blocks a mutation — the write already happened — but it
must never be silent either. It returns `{ audit_failed: true, trace_id }`, the server
functions spread that into their return value, and **the MCP tools were dropping it**
while building their curated payload. So an operator whose audit row failed to write saw
a clean success.

Fixed in `src/lib/mcp/tools/_safe-store-error.ts` (`withAuditOutcome`) and applied to the
six tools whose server path audits: `store-set-variants`, `store-update-product-draft`,
`store-create-product-draft`, `store-create-product-from-json`,
`store-attach-digital-asset`, `store-set-product-active`.

Test: `022-c2-06-audit-failed-surfacing` — **13/13**, including the negative control that
the authority still spreads `...audit` (if it stopped, every wrapper would hoist nothing
and the tests would pass while the feature was dead) and that the audit function never
throws.

## Scenarios

| # | Scenario | Path | Test | Result |
|---|---|---|---|---|
| 1 | Browse → PDP (physical / digital / power-up / bundle / free claim) | store public catalogue + PDP components | `022-s-packages` (7) | **7/7 pass** |
| 2 | Bag → checkout quote (guest + member discounts, promo, shipping region) | `commerce-quote-resolver` → order writer | `commerce-order-writer` | **3 FAILED / 4 passed — see below** |
| 3 | Price revalidation between summary and pay | quote hash refuses a changed price | `022-s-price-revalidation` (3) | **3/3 pass** |
| 4 | Refund ceiling (cumulative refunds ≤ captured) | `assert_refund_allowed` | `022-s-refund-ceiling.pglite` (15) | **15/15 pass** |
| 5 | Itemless paid order refused (sandbox simulator) | `previewSettlementRefusal` | `022-s-no-itemless-paid` (5) | **5/5 pass** |
| 6 | Store MCP matrix (every product type × action, propagation targets) | store MCP tools | `022-sm-store-mcp-matrix` (49) | **49/49 pass** |
| 7 | Audit failure surfaced, not silent | `withAuditOutcome` + authority | `022-c2-06-audit-failed-surfacing` (13) | **13/13 pass** |
| 8 | Publish idempotency (replay writes no second audit / effects) | `publishProduct` | `022-s-publish-idempotent` | not re-run in this session |
| 9 | Publish → confirm token replay / other-actor refusal | `_confirm-token` | `022-sm-publish-confirm-retry` | not re-run in this session |
| 10 | Error mapping (no raw Postgres message reaches the caller) | `safeStoreToolError` | `022-sm-error-mapping` | not re-run in this session |
| 11 | Download / library, tracking card, refund request UI | orders + library routes | — | **NOT WALKED** |
| 12 | Product unpublish / archive / delete (articles + feeds) | `confirmVisibilityChange` | `022-s-publish-idempotent` | not re-run in this session |

## BLOCKER — row 2 is red, and I did not explain it

`commerce-order-writer.test.ts` → **3 failed / 4 passed**. This is the money path.

```
× writes the exact quote for member with no independent discount arithmetic
  → expected "spy" to not be called at all, but actually been called 1 times
× writes the exact quote for guest with no independent discount arithmetic
  → same assertion
× fails the draft and stops before payment when item persistence fails
  → same assertion
```

All three fail on the same shape: a spy expected to be untouched was called once. That
reads as either (a) the order writer now calls something it should not, or (b) a shared
mock gained a call from an unrelated path. **I did not run a HEAD baseline, so I cannot
say whether this is a regression or pre-existing** — and I did not fix it, because
changing the money path on a guess is worse than reporting it.

Owner/coordinator decision needed before the store is called final.

## Not claimed

- No live order, payment, refund or download was exercised.
- Rows 8–10 and 12 are source readings against existing tests, not measurements.
- Row 11 was not walked at all.
