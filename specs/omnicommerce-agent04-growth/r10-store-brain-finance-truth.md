# R10 Store Brain finance truth follow-up

Parent analytics commit: `734c0d55bd3e6e63026971497392f4845908cf3b`.
Branch: `feat/omnicommerce-04-analytics-r10`.
This is source and local test evidence. No deployment, production data read/write, provider send, or production financial reconciliation is claimed.

## Concrete defects corrected

Store Brain previously included orders with a missing original payment mode in live finance when their payment rows reconciled. A capture alone cannot establish whether that historical transaction was live or sandbox. It also synthesized a zero-valued MYR currency bucket when both reporting cohorts were empty.

The follow-up makes original order mode explicit and immutable in the finance interpretation. Sandbox and free orders are excluded and counted separately. Null, missing, or unsupported modes remain a reconciliation problem: the affected original currency row returns unavailable monetary and buyer values with `original_payment_mode_unknown`. A mode is never inferred from the runtime provider configuration, a capture, or a zero amount.

A complete source with no candidate live or unknown-mode orders now returns `state: "empty"` and `rows: []`. It has no evidence for an invented default currency. When a known currency appears in the comparable prior cohort and has no current orders, the verified current zero for that observed currency is retained.

Duplicate order identity across the current/prior cohorts also makes the affected currency unavailable. Distinct registered-buyer counts continue to use active paid orders, excluding guests and fully refunded orders; gross capture/refund totals retain fully refunded orders. The dashboard and exports now spell out these different bases.

## Reader and health contract

The finance reader reads all original modes in its bounded complete order source before classifying them. It no longer hides unsupported modes behind a live/null query filter. It requests payment/refund evidence only for explicit live order IDs. The exact-count pagination and 10,000-order refusal ceiling remain in force.

Every finance result contains `sourceHealth`:

| Field | Meaning |
| --- | --- |
| `orders`, `payments`, `refunds` | `complete` or `unavailable` for the relevant source read |
| `currentOrders`, `previousOrders` | Exact comparable-window lifecycle cohort sizes, or null when unavailable |
| `explicitLiveOrders` | Orders with an explicit original live mode across the comparable cohorts |
| `excludedSandboxOrders`, `excludedFreeOrders` | Explicitly excluded mode counts |
| `unknownModeOrders`, `unknownCurrencyOrders` | Source uncertainty; never converted into a live amount or currency |
| `modeBasis` | `original_order_mode_explicit_live_only` |
| `accountBuyerBasis` | `active_paid_order_accounts_excluding_fully_refunded` |

Counts remain null when their source is not proven complete. Successful order reads remain visible as health evidence when a later payment/refund read fails, while the finance amounts stay unavailable. Empty relevant capture/refund cohorts require no database query and are known complete.

This stricter interpretation can expose existing historical mode gaps. It intentionally requires reconciliation before reporting those currency totals. The wider shared revenue helper's legacy null-mode compatibility policy was not altered for unrelated consumers.

## Dashboard and export contract

The only consumer edit is `src/routes/admin.store.brain.tsx`. No shared layout, store purchase flow, Agent03 product component, or campaign action component was changed.

- Finance empty, partial, and unavailable states are visible, with bounded explanatory text and source health.
- Copied summaries and PDFs include the same finance states, source completeness, original-mode exclusions, currency rows, and retention definition. JSON already includes the finance object and now carries its health fields.
- The existing count of checkout observations is labelled **Checkout-start events**, rather than asserting that every event is a distinct newly created order.
- The selected reporting period is labelled as a Malaysia calendar week; current-week comparisons use the existing equal-elapsed prior-week boundary rather than describing the partial week as the last seven days.
- Existing payment-event ratios remain event ratios. They are not relabelled as distinct-customer conversion or authoritative capture.

The existing admin-only MCP `store_get_brain_finance` consumer was inspected: it already passes successful/partial reports through and returns an explicit failure for unavailable reads. Its additive `empty` report is a complete result with no currency rows. No MCP code or permissions changed.

## Verification

Root authorized one bounded happy-dom run after the shared release guard. No PGlite, full TypeScript check, production build, or dependency installation ran.

```powershell
node node_modules/vitest/vitest.mjs run --project unit --maxWorkers 1 --minWorkers 1 src/test/omnicommerce-brain-finance.test.ts src/test/omnicommerce-brain-finance-health.test.ts src/test/omnicommerce-brain-finance-ui.test.tsx src/test/omnicommerce-store-brain-reader.test.ts src/test/omnicommerce-store-brain-segmented.test.ts src/test/spec037-store-brain-drafts.test.ts
```

Result: **6 files / 37 tests passed**, 8.32 seconds, tool-reported start 07:57:25, PID 37308 exited 0.

| Suite | Tests | Evidence |
| --- | ---: | --- |
| Existing finance cohort | 3 | Malaysia week, capture/refund reconciliation, currencies, distinct retention; empty-source assertion now requires no invented currency |
| New finance health | 18 | Missing/unsupported original mode despite capture, duplicate identity, current zero in known prior currency, distinct buyers, exclusions, small-page completeness, exact empty, unavailable counts, source cap/missing count, payment/refund failures, invalid timestamps |
| New finance UI | 3 | Real route component renders empty/unknown/unavailable states; copied summary preserves the same evidence and omits fabricated MYR zero |
| Existing Store Brain reader | 2 | Complete paginated first-party source reads and failed order-line refusal |
| Existing segmented evidence | 6 | Separate currencies/modes, unavailable invalid amounts, separate free claims |
| Existing draft boundary | 5 | Evidence-backed draft-only recommendations without fabricated uplift/provider acceptance |

The focused process completed before the slot was released to the article lane. No validation retry loop was used. Local logs are not committed. PDF export source was inspected and shares the same data contract, but no generated PDF visual review or live browser smoke is claimed.

## Integration and remaining work

This follow-up is a separate commit after the actor/consent/money-mode/geo fix. Root owns cherry-pick order, exact-SHA independent review, the shared compiler/full guard lease, and deployment acceptance.

The additive type changes are `finance.state = "empty"` and required `finance.sourceHealth`. The route consumer is updated. External mocks or independently maintained finance object literals must supply the health object. No database schema change is required.

Remaining acceptance includes integrated TypeScript/full gates, deployed original-mode reconciliation, live dashboard/export smoke, and provider-console parity. Route/journey coverage outside this slice remains wider Agent04 work; this follow-up does not claim whole-app analytics completeness.

Skills applied: `wb-workbuddy` for scoped ownership, resource coordination and source-versus-live evidence; `wb-expert-ad-tracking-technical-expert` for original transaction mode, distinct observation/capture definitions, unknown-state treatment and no invented measurement.
