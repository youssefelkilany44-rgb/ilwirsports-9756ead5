# R109 - Cart quantity and owner synchronization (2026-11-28)

Owner annotation: /cart Obsidian Energy Signal Jersey, L, Standard, quantity 1. Baseline origin/main 0020df111 (R108); public source fingerprint 8912863cc4daee75abd7e1d383ab3e78c1d79ade519a1d94c0cd3daa4b1540c7 confirmed before edits. Historical Cart.tsx at 0309ef184 inspected. Actual authenticated browser click/network trace was unavailable, so the exact production click failure is not attributed to a single proven cause.

## Findings and changes
- R108 quantity writes accepted error envelopes as successes, had no precise affected-row acknowledgment and unlocked before a confirmed refetch. Reproduced in mounted Cart tests. Owner-bound affected row/quantity verification; optimistic exact-line update, rollback, serialized controls, min 1/max 20, separate remove, pending checkout fence. Bag badge uses the same actor-epoch cache.
- Native production catalogue read: jersey is a preorder, zero stock is not a restriction; saved customization matches the current revision/hash. Authenticated own-row quantity 1->2->1 passed in a rolled-back transaction.
- Existing owner-only commerce hint now invalidates cart namespace. Cart and member shipping checkout subscribe; new trigger on carts uses the preexisting cart_items activity trigger and existing owner RLS hint. Native DDL/write subtransaction demonstrated revision advance and restoration of original quantity/trigger on rollback. No raw cart table publication or payment settings change.
- Same cart component and server write independent of payment mode; no additional live payment authorization, payment initiation or order mutation.
- Shopify cart-change API and TanStack Query optimistic-update/rollback guidance reviewed; repository HitPay skill inspected.

## Verification
- 7 new actual-component tests plus 1 existing owner-scoped invalidation test: 8/8 green after red reproduction. Native SQL rollback checks passed.
- Representative broader checks on initial quantity patch: 207/223 plus 159/177 passed (366/400 across 45 files). All 34 failures reproduced unchanged on isolated R108 baseline: 015-digital-no-shipping (3), cart-digital-preview-no-shipping (12), catalogue-consumers-converted (1), membership-issue5-matrix (7), membership-price-contract-021 (8), admin-order-status-cas (2), admin-order-status-update (1). Do not certify all journeys or claim these failures fixed.
- Full typecheck on initial patch passed; final typecheck to be recorded in release report. No full project suite, real authenticated browser multi-client matrix, actual provider settlement, or live money mode switch performed.
- Production acceptance and migration installation to be recorded separately based on observed results.
