# Spec 037 — Additional owner screenshot requirements (037-A20–037-A28)

**Owner source:** 24 November 2026 execution mission §2; nine newly named customer-facing screenshot requirements. Exact screenshot pixels/text are not all mounted in this integration worktree: use the owner's supplied labels and evidence actually observed in a guest Ego Lite run, without inventing screenshot specifics.

**Immutable indexing:** This file extends, never renumbers or replaces, [the original A01–A19 register](owner-annotations-19.md). The union is linked from [the canonical 28-row acceptance ledger](owner-annotations-28.md); only the integration lane may tick final-stage checkboxes after proof. Original eighteen workstreams in [tasks.md](tasks.md) remain separate.

**Source checkpoint:** 24 Nov 2026, base PR #177 e651c8ccf57edb7b9b85547573d2fbf0b6fcd704; production Lovable still at main ceac735c9b2e71570bc150f8ac19d5258a59cde2. Ego Lite 0.6.3.17 observed guest /store and 320px category list; there is no authenticated production acceptance.

**Acceptance:** No individual screenshot requirement is LIVE_ACCEPTED. Even correct source behavior does not constitute independent review, merge, deployed SHA, signed-in QA or final owner acceptance.

## 037-A20 — Store header icons
- **Screenshot annotation / requirement:** Owner 24 Nov Spec 037 §2 `037-A20` — Store header icons; exact selected pixels not independently available.
- **URL, React UI:** /store; src/components/store/Storefront.tsx, customer header links.
- **Backend / tables / MCP:** Customer identity and order/library/wishlist/cart counts; existing auth and checkout authority.
- **Role:** guest, customer. **Current observation:** Ego Lite guest /store showed My orders, Wishlist and Cart; My library was not visible in that guest header. That alone does not prove an authenticated defect.
- **Desired acceptance:** Coherent visible/accessible My orders, My library, Wishlist and Cart links/icons with correct signed-in and guest behavior and real badge counts.
- **Priority / dependencies / security:** P1; A21/A22/A24/A25; account enumeration, misleading unread counters.
- **Implementation:** Verify authenticated header conditions and route targets, labels, responsive icon affordances, loading/empty states and focus order.
- **Tests / expected outcome:** 320/375/493/768/1280 viewports, screen reader names, guest redirects and signed-in route and count parity.
- **Review / GitHub:** No independently reviewed/merged implementation proven for this specific new owner row. Agent 2 owns A20–A25; Agent 3 owns A26–A28; Agent 5 validates integration. Source branches #181/#183 are draft and must be checked by current SHA.
- **Lovable / production acceptance:** None for the complete requirement; no authenticated final receipt. Guest baseline is not deploy acceptance.
- **Status:** `UNSTARTED`; **remaining blocker:** Authenticated header, badge count and responsive test evidence missing.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] authenticated live accepted [ ] final owner accepted.

## 037-A21 — Digital library
- **Screenshot annotation / requirement:** Owner 24 Nov Spec 037 §2 `037-A21` — Digital library; exact selected pixels not independently available.
- **URL, React UI:** /library; src/routes/library.tsx and digital entitlement/download handlers.
- **Backend / tables / MCP:** Server-authoritative paid/free digital entitlements, license/access controls and signed expiring download links.
- **Role:** authenticated buyer; guest with lawful receipt access only where supported. **Current observation:** Source route exists; owner screenshot asks for a usable My library and remaining download allowance. No authorized live entitlement was tested.
- **Desired acceptance:** List purchased items with correct quota/expiry, working authorized download, understandable exhaustion/retry and no unauthorized asset exposure.
- **Priority / dependencies / security:** P0; A20/A22/A15; entitlement leakage, unauthorized repeat download.
- **Implementation:** Use settled order/entitlement authority for library projection; protect assets, quotas and signed URL lifecycle; no fabricated leftover counts.
- **Tests / expected outcome:** Guest/no-entitlement owner/other-user, successful/expired/exhausted/quota race, shared browser and mobile signed asset download.
- **Review / GitHub:** No independently reviewed/merged implementation proven for this specific new owner row. Agent 2 owns A20–A25; Agent 3 owns A26–A28; Agent 5 validates integration. Source branches #181/#183 are draft and must be checked by current SHA.
- **Lovable / production acceptance:** None for the complete requirement; no authenticated final receipt. Guest baseline is not deploy acceptance.
- **Status:** `UNSTARTED`; **remaining blocker:** No authenticated entitlement/digital-download receipts or authorization negative controls.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] authenticated live accepted [ ] final owner accepted.

## 037-A22 — Customer Orders header and support
- **Screenshot annotation / requirement:** Owner 24 Nov Spec 037 §2 `037-A22` — Customer Orders header and support; exact selected pixels not independently available.
- **URL, React UI:** /orders; src/routes/orders.tsx; /contact where authorized.
- **Backend / tables / MCP:** Customer orders scoped by owner or guest token and support contact workflow.
- **Role:** guest, buyer, support staff with role scope. **Current observation:** My orders link is present on guest /store. Requested customer Orders header and support action have not been authenticated-tested.
- **Desired acceptance:** Consistent Orders title/header, clear Message support affordance, identity-safe order navigation and contextual order details.
- **Priority / dependencies / security:** P1; A20/A23/A19; customer data leakage or support misrouting.
- **Implementation:** Check summary and header consistency; authorize support link/chat against a concrete order when appropriate.
- **Tests / expected outcome:** Guest/owner/stranger, empty list, abandoned vs paid labels, order detail back-nav and support mobile keyboard use.
- **Review / GitHub:** No independently reviewed/merged implementation proven for this specific new owner row. Agent 2 owns A20–A25; Agent 3 owns A26–A28; Agent 5 validates integration. Source branches #181/#183 are draft and must be checked by current SHA.
- **Lovable / production acceptance:** None for the complete requirement; no authenticated final receipt. Guest baseline is not deploy acceptance.
- **Status:** `UNSTARTED`; **remaining blocker:** No authenticated Orders, support channel or role-negative acceptance.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] authenticated live accepted [ ] final owner accepted.

## 037-A23 — Abandoned orders and savings presentation
- **Screenshot annotation / requirement:** Owner 24 Nov Spec 037 §2 `037-A23` — Abandoned orders and savings presentation; exact selected pixels not independently available.
- **URL, React UI:** /orders and /cart; customer order-status and discount displays.
- **Backend / tables / MCP:** Signed order state, immutable server quote, discounts/refunds, payment provider receipts.
- **Role:** buyer, guest receipt viewer, staff finance. **Current observation:** Owner highlighted abandoned order and savings messaging. No exact amount or discount has been verified in this worktree.
- **Desired acceptance:** Never show abandoned/cancelled as paid; calculate savings from a provable accepted quote/list-price baseline and real discount, not synthetic MSRP.
- **Priority / dependencies / security:** P0; A17/A22/A25; fabricated money, incorrect order status.
- **Implementation:** Reconcile status presentation with provider-backed settled state and quote line identities; explicitly distinguish promotional price versus actual discount.
- **Tests / expected outcome:** Abandoned and sandbox non-revenue, refunded/partially refunded, zero discount, expired code, refreshed or cross-device receipt.
- **Review / GitHub:** No independently reviewed/merged implementation proven for this specific new owner row. Agent 2 owns A20–A25; Agent 3 owns A26–A28; Agent 5 validates integration. Source branches #181/#183 are draft and must be checked by current SHA.
- **Lovable / production acceptance:** None for the complete requirement; no authenticated final receipt. Guest baseline is not deploy acceptance.
- **Status:** `UNSTARTED`; **remaining blocker:** No signed checkout/payment evidence or quote-to-savings parity.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] authenticated live accepted [ ] final owner accepted.

## 037-A24 — Wishlist
- **Screenshot annotation / requirement:** Owner 24 Nov Spec 037 §2 `037-A24` — Wishlist; exact selected pixels not independently available.
- **URL, React UI:** /wishlist; src/routes/_authenticated/wishlist.tsx; /store wishlist controls.
- **Backend / tables / MCP:** Wishlist identity, authorized mutations and cross-tab cache revalidation.
- **Role:** guest, signed-in customer. **Current observation:** Guest /store exposes Wishlist and Save to wishlist controls. Saved-state persistence not accepted.
- **Desired acceptance:** Clear add/remove feedback, accurate saved-state after reload/sign-in, authenticated list and accessible empty state.
- **Priority / dependencies / security:** P1; A20/A25; cross-user wishlist leakage, false saved state.
- **Implementation:** Use one stable product identity and authoritative persisted wishlist; reconcile optimistic changes or rollback on failure.
- **Tests / expected outcome:** Unauthenticated action, same-account cross-tab and device, removed product, out-of-stock, network failure, 320px accessible action.
- **Review / GitHub:** No independently reviewed/merged implementation proven for this specific new owner row. Agent 2 owns A20–A25; Agent 3 owns A26–A28; Agent 5 validates integration. Source branches #181/#183 are draft and must be checked by current SHA.
- **Lovable / production acceptance:** None for the complete requirement; no authenticated final receipt. Guest baseline is not deploy acceptance.
- **Status:** `UNSTARTED`; **remaining blocker:** No signed-in read/write receipts and concurrency/cache tests.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] authenticated live accepted [ ] final owner accepted.

## 037-A25 — Cart drawer and state synchronization
- **Screenshot annotation / requirement:** Owner 24 Nov Spec 037 §2 `037-A25` — Cart drawer and state synchronization; exact selected pixels not independently available.
- **URL, React UI:** /store and /cart; src/routes/cart.tsx and store cart hooks/components.
- **Backend / tables / MCP:** Versioned canonical cart line/variant, pricing/stock quote, idempotent mutation and shipping eligibility.
- **Role:** guest/customer checkout. **Current observation:** Guest store has a Cart control. In-app navigation, add/remove race and drawer count parity not yet verified here.
- **Desired acceptance:** Drawer count, cart page and checkout quote agree after add/remove/variant edits, reload and sign-in without stale success toast.
- **Priority / dependencies / security:** P0; A20/A23/A26; stale price, oversell, lost discount.
- **Implementation:** Unify event/cache invalidation around accepted cart mutation, loading guard and server quote authority; preserve guest cart safely.
- **Tests / expected outcome:** Add same item twice, variant change, rapid clicks, out-of-stock, back/forward in-app navigation and 320/375/493.
- **Review / GitHub:** No independently reviewed/merged implementation proven for this specific new owner row. Agent 2 owns A20–A25; Agent 3 owns A26–A28; Agent 5 validates integration. Source branches #181/#183 are draft and must be checked by current SHA.
- **Lovable / production acceptance:** None for the complete requirement; no authenticated final receipt. Guest baseline is not deploy acceptance.
- **Status:** `UNSTARTED`; **remaining blocker:** No end-to-end customer cart, coupon, shipping or cross-tab acceptance.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] authenticated live accepted [ ] final owner accepted.

## 037-A26 — Product personalization CTA
- **Screenshot annotation / requirement:** Owner 24 Nov Spec 037 §2 `037-A26` — Product personalization CTA; exact selected pixels not independently available.
- **URL, React UI:** /product/:slug; src/components/store/ProductDetail.tsx.
- **Backend / tables / MCP:** Product/variant personalization capability, validated custom data and immutable signed quote.
- **Role:** guest/buyer, merchant. **Current observation:** Product personalization CTA is owner-requested; no eligible personalized product or provider receipt identified.
- **Desired acceptance:** Show correct customizable versus non-customizable CTA, required inputs and proof of personalized line item in cart and receipt.
- **Priority / dependencies / security:** P1; A08/A25/A27; invalid custom text, unpriced options, downstream fulfillment leak.
- **Implementation:** Discover canonical customizable-product schema; validate allowed characters/length, price and fulfillment fields before mutation.
- **Tests / expected outcome:** Eligible/ineligible product, required option missing, localized labels, quote parity, order replay, injection and mobile focus.
- **Review / GitHub:** No independently reviewed/merged implementation proven for this specific new owner row. Agent 2 owns A20–A25; Agent 3 owns A26–A28; Agent 5 validates integration. Source branches #181/#183 are draft and must be checked by current SHA.
- **Lovable / production acceptance:** None for the complete requirement; no authenticated final receipt. Guest baseline is not deploy acceptance.
- **Status:** `UNSTARTED`; **remaining blocker:** Personalization product/schema and authorized QA cart receipt not established.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] authenticated live accepted [ ] final owner accepted.

## 037-A27 — Product taxonomy and category filtering
- **Screenshot annotation / requirement:** Owner 24 Nov Spec 037 §2 `037-A27` — Product taxonomy and category filtering; exact selected pixels not independently available.
- **URL, React UI:** /store; src/lib/store-category.ts; src/components/store/Storefront.tsx.
- **Backend / tables / MCP:** Published product kind/categories, localized taxonomy, QA/archived eligibility projection.
- **Role:** guest and merchant catalog. **Current observation:** Guest /store displayed ALL plus multiple locale variants of a physical-gear category; actual category IDs/counts need backend validation.
- **Desired acceptance:** Stable canonical category IDs with correct locale labels and accurate filtered product counts; no category duplication or private QA leakage.
- **Priority / dependencies / security:** P1; A07/A28; cross-language duplicate filters, false stock/QA exposure.
- **Implementation:** Normalize category IDs separately from translated labels, tie filters to published product classification and selected locale.
- **Tests / expected outcome:** One locale at a time, all/physical/digital/entitlement, keyboard filter, mobile scroll, filter empty and QA exclusion.
- **Review / GitHub:** No independently reviewed/merged implementation proven for this specific new owner row. Agent 2 owns A20–A25; Agent 3 owns A26–A28; Agent 5 validates integration. Source branches #181/#183 are draft and must be checked by current SHA.
- **Lovable / production acceptance:** None for the complete requirement; no authenticated final receipt. Guest baseline is not deploy acceptance.
- **Status:** `REPRODUCED`; **remaining blocker:** Category query parity and multilingual page behavioral acceptance missing.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] authenticated live accepted [ ] final owner accepted.

## 037-A28 — Localization consistency
- **Screenshot annotation / requirement:** Owner 24 Nov Spec 037 §2 `037-A28` — Localization consistency; exact selected pixels not independently available.
- **URL, React UI:** /store and customer commerce routes; locale/language and i18n components.
- **Backend / tables / MCP:** Locale negotiation, persisted language preference and localized product taxonomy/content.
- **Role:** guest, buyer, merchant. **Current observation:** Observed on live guest /store at desktop and 320px: 'PHYSICAL GEAR', 'PERALATAN FIZIKAL', Arabic 'عتاد رياضي', and 'PERLENGKAPAN FISIK' shown simultaneously as separate buttons.
- **Desired acceptance:** One coherent selected language per UI surface, correct currency/date translation and RTL where needed, without mixing independent translated category labels.
- **Priority / dependencies / security:** P1; A27/A20; accessibility, accidental locale-state reset, malformed Arabic labels.
- **Implementation:** Trace locale source, format customer-facing labels once per locale, preserve stable category IDs and accessible fallback translations.
- **Tests / expected outcome:** English/Malay/Arabic/Indonesian locale switch, RTL tab/focus, 320/375/493/768/1280, storage/guest SSR hydration.
- **Review / GitHub:** No independently reviewed/merged implementation proven for this specific new owner row. Agent 2 owns A20–A25; Agent 3 owns A26–A28; Agent 5 validates integration. Source branches #181/#183 are draft and must be checked by current SHA.
- **Lovable / production acceptance:** None for the complete requirement; no authenticated final receipt. Guest baseline is not deploy acceptance.
- **Status:** `REPRODUCED`; **remaining blocker:** Live cross-language filter bug reproduced; fix and localized regression/live QA open.
- **Checkpoints:** [ ] implementation [ ] focused tests [ ] independent review [ ] merged [ ] deployed identity [ ] authenticated live accepted [ ] final owner accepted.

## Crosswalk and counting rules
- Original 19 register: A01–A19, no renumbering, counted separately.
- This file: A20–A28, exactly nine new screenshot requirements.
- Canonical ledger: exactly 28 rows; original 18 workstreams and 16 MCP capability families remain separately enforced.
- No estimates, screenshot selections, provider payment or entitlement receipts were inferred from guest UI.
