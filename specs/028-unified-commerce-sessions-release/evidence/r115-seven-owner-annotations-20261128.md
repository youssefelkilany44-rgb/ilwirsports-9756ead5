# R115 - seven owner annotations (28 November 2026 MYT)
Source: owner browser annotations 1-7, /checkout, /cart, /store, /orders; prior R114 deployed source 84e94b4f4b01606ace785d35ff765ec397adb2b0, runtime digest 4bc8a03e51d20ce301fc34237505d0d9c62066024ae342023084790054841ffb verified by prior live probe. Screenshots are evidence of symptoms, not database authority. Owner authorizes protected merge and deploy; no authorization to fabricate a payment or contact real customers during QA.

| ID | Owner requirement (faithful summary) | Acceptance |
|---|---|---|
| R115-01 | Premium Continue checkout recovery; not ugly technical text | Stable mobile cards, concise prior-order reference and explicit new purchase versus resume; preserve original request and duplicate-charge protection |
| R115-02 | Assess Explore the network conversion effect; remove only shopping surfaces if appropriate; target at least 2% sales conversion | Remove unrelated promotional link cloud in commerce; retain legal/support and public SEO outside commerce; measure paid live conversions, not simulated orders |
| R115-03 | Secure checkout tap should feel immediate, no bare Loading screen | Route preloading, stable accessible skeleton, account-scoped display only; authoritative fresh cart/quote on submit; measure cold/warm latency |
| R115-04 | Admin Store Orders shortcut with incoming-order bubble | Server-authorized exact actionable count, separate test/live, realtime invalidation, no customer data exposure |
| R115-05 | Admin must not message own store support in merchant mode | Merchant operations entry; in-app customer communication/guest email, no contact sent by QA |
| R115-06 | Admin order list mobile-friendly, all buyer types, free orders and tracking | Existing merchant endpoint and filters, state-appropriate actions; preserve personal customer history |
| R115-07 | Quick actions like Shopify/Shopee/Lazada for all product types, step-by-step, synchronized admin/customer | Reuse server transitions and audit/permission guards; physical, digital, XP, free, mixed/competition, membership; verified payment before fulfillment; no self-support/unsafe payment overrides |

## Architecture decisions
- Reuse existing merchant list/detail, rather than create a parallel order database or duplicate mutation endpoints.
- Staff may buy in personal mode; storefront merchant shortcut links to the authorized merchant workbench. Separate staff and customer scopes. No privilege from UI alone.
- No broad public production mode switch for QA. Isolated fixtures for Sandbox; keep original external payment attempt identity and preserve prior R112-R114 protections. Started-payment cross-mode orchestration, genuine OCR/provider acceptance and full five-persona plus admin verification remain open.
- UI targets: p75 LCP <=2.5s, INP <=200ms, CLS <=0.1; 44px touch targets, reduced motion; conversion >=2% is target, not a result. Validate paid live funnel against existing analytics.
- Repository UI/UX Pro Max skill was inspected; only SKILL.md present in this checkout, no bundled search script verified.
- Phase workflow uses attached v3 ledger/verify-first and v2 templates. No production migration required for proposed view-only improvements; do not bypass protected gates.

## Source implementation checkpoint (29 November MYT)
- T148 and T149 source-tested. T150 partial: quick-action entry and truthful receipt states, no duplicate mutation endpoints. Merchant count excludes Sandbox/unknown and scopes to store merchandise, includes free actionable records, fails closed if scan incomplete; server staff guard and actor/revision-bound reads. Store staff use merchant entry, personal order history retained. Guest email and member in-app DM replace self-directed store WhatsApp; customer WhatsApp opt-in contact remains a separate requirement (no assumed consent from shipping phone).
- Test batches: checkout/chrome/recovery 40/40; merchant scope/shortcuts 52/52; expanded cart/receipt/merchant/chrome 76/76, including 21 initially failing cart regressions corrected (missing React hook import, router mocks). Batches overlap; not a full suite.
- No payment write, production environment change, migration, or real customer communication. Full gate and deployment proof remain open until observed. No claim that conversion/performance targets or all buyer/provider flows pass.
- NEXT: complete exact type check and protected static review; push release branch; merge/publish only after gate; verify runtime digest and authenticated persona/two-client matrix. Retain T147/T150/T151 and prior open gates.

## Verified R115 release and read-only browser acceptance (29 November MYT)
- PR #238 / main dcd70bf98dc2ea5957d385317426c4a42d96a1c0; published deployment c11f02a1-c096-46f5-a860-97299a1f6e48. Exact runtime digest e8ac49f225038e8b91ee6441fcb34bed53197a378394576a4ed7f7a65012b1f5 verified on both domains and stable during browser test.
- Mobile 375x812 read-only routes: guest and Plus store/product/cart/checkout/orders/membership HTTP 200, target surfaces present, no horizontal overflow, no observed page exceptions/site 5xx. Guest orders restricted as expected; Plus orders success. Admin store/merchant orders HTTP 200, merchant shortcut shown, personal orders link present, no self-support inquiry, no overflow or exceptions. Shopping distraction footer absent on tested commerce pages, support footer retained. No actual payment, cart mutation, or customer contact exercised.
- Free/Pro/Elite stopped at strict fixture identity mismatch (saved account identity vs QA register); not buyer-journey failures or passes. Preserve identity fences; full authenticated and isolated payment acceptance remains open. The browser script exited 0 but per-persona failures supersede the process status.
