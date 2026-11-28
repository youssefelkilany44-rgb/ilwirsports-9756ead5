# R110 — quiet commerce, shipping validation, admin acknowledgements (2026-11-28)

Base: R109 main 5782cc89d94a6a6bdb14f8cbdc51a3b0e7fcb2a0, public digest d957912382d411a397cb9327e686a5883a65770d7f49aae3e9920386ab97f122 observed before edits.

## Owner screenshots and native diagnosis
- Cart at quantity two showed the correct line amount but removed the quote summary while fetching. Same-key confirmed quote data can be shown during background revalidation; a new request without a confirmed total shows only an honest same-currency item subtotal. Mixed-currency carts do not invent an aggregate. The cart's navigation gate differs from the checkout's money authorization gate.
- Production client error occurrence aggregate contained the postcode mismatch rejection and one customer_read_scope_changed cart query. Owner screenshot contained six digits for Malaysia. The order writer already rejected that format before the order insert. The existing generic creation-uncertainty path presented an inappropriate recovery warning for this deterministic input problem. A shared MY/SG format check now focuses the member/guest postcode field before creating a request identity. Existing uncertain attempts are not silently discarded. Other configured destinations retain their existing free-form policy. Format validation is not address verification.
- After ownership check, cart rows/rates/bundles are fetched concurrently. Quote volume/bundle/gift rules are fetched concurrently after paid-line validation. All checks remain fail-closed; no change to quote math, order-write idempotency, provider configuration, or financial authorization.
- Admin list and detail order status actions require positive server acknowledgement; detail also verifies returned order ID and target status. HTTP 200 transport fallback is not success. No change to fulfillment permissions or competition entitlement restrictions.

## Test evidence
- Five original regression probes reproduced missing cart/guest summaries and member/guest postcode behavior; focused green 44/44.
- Deferred-response tests reproduced serial quote and cart reads, then passed; pricing and digital suites green 52/52.
- Mixed currency and admin status guard tests reproduced defects; focused green 27/27. CAS fixture now models entitlement classification and adds a negative guard test.
- Repaired obsolete digital fixtures (15 baseline failures) and admin fixtures/static scope (3 baseline failures), not financial safeguards. Initial broader run 433/450 (44/48 suites); 16 known pre-existing membership/catalogue failures plus one obsolete authenticated cart-badge fixture. Updated fixture preserves account-scope validation, targeted rerun 12/12.
- Baseline membership-price-contract-021, membership-issue5-matrix and catalogue-consumers-converted remain release blockers for a *whole-store* certification. No skipping or assertion weakening of those suites.
- Source/automated tests only, plus read-only native diagnosis. No real charge, provider settlement, global mode toggle, live order creation, or customer data modification. No measured browser INP or p95 server latency. Actual authenticated five-persona and admin two-client Sandbox journey matrix and corresponding Live rail readiness remain open.

## Reference architecture
Shopify Ajax cart API bundled section rendering: https://shopify.dev/docs/api/ajax/reference/cart#bundled-section-rendering
TanStack Query optimistic updates: https://tanstack.com/query/latest/docs/framework/react/guides/optimistic-updates
Shopify test orders: https://help.shopify.com/en/manual/checkout-settings/test-orders
Web Vitals INP: https://web.dev/articles/inp (good threshold p75 <=200ms; target only, not measured here).
Shared commerce rules and UI in both payment environments; isolate credentials, test effects and provider settlement. Never treat a test provider as proof of real settlement.

Final combined rerun: 434/450 passed, 45/48 suites passed; the 16 failures are the three named baseline suites (8 + 7 + 1). Full TypeScript noEmit returned exit 0 after all production changes. No new failing suite remains in the selected matrix.
