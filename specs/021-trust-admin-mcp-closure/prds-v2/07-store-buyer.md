# PRD 07 — Store buyer (BRD + PRD)
Version 2.0 · 2026-10-17 · Status: partial · Owning specs: 003, 006, 011, 012, 015, 016, 018, 019, 020, 021 · Owner gates: BUY-G1–G6
Live baseline: e9d1a328 (recorded by brief, not re-probed) · Supersedes: earlier Store buyer draft only where re-verified below.
Evidence root: D:/app/ilwirsports2/_codex_work/phase-c-0929/. Paths below are relative to this root.

## 0. TL;DR (5 lines max)
- Make catalogue truth reliable without claiming that simulator settlement proves genuine provider delivery.
- Release 021 hides QA products on every public projection and verifies existing buyer safeguards; commerce expansion is next.
- Preserve one immutable server quote, guest ownership boundaries, asynchronous delivery and sandbox-only policy.
- Payment, entitlement, receipt delivery and published-build correctness require separate evidence.
- No application code, database changes, provider calls or production data mutations are authorized by this document.

## 1. Business context (BRD)
### 1.1 Problem statement
- Buyers need to know what is purchasable, what they owe and whether payment actually completed.
- ORL F1/F2 request error-free real orders and a prompt accepted state: OWNER_REQUEST_LEDGER.md:61–63.
- R1 records publicly visible QA products and no genuine webhook proof in the later run: research/R1-user-evidence.md:355–374.
- These are historical observations, not a fresh measurement of today's runtime.
- The number of affected buyers, lost revenue and conversion baseline are UNVERIFIED; no invented market-size claim is used.
### 1.2 Business objectives
- Proposed trust objective: zero QA products reachable through the enumerated public surfaces in ten post-publish sweeps.
- Proposed correctness objective: zero cent-level disagreements across nine money surfaces for each approved sandbox journey.
- Proposed operational objective: 100% of approved test payments reconcile to one authoritative order and independently reported delivery outcome.
### 1.3 Why now / unlock / cost of not doing
- Catalogue honesty is an explicit 021 trust fix; provider proof is a prerequisite to any later live-key decision.
- A successful return URL without settlement proof can give buyers false certainty and create duplicate payment attempts.
- Preserving the existing kernel avoids a second pricing system and a new reconciliation burden.
### 1.4 Constraints
- Constitution I and IV separate source, deployment, DB, browser, provider and notification evidence: .specify/memory/constitution.md:35–48,85–96.
- Constitution II binds all totals to calculateCommerceQuote and a persisted snapshot: .specify/memory/constitution.md:50–63.
- Constitution III/V require privacy projections and error/restricted states instead of false zeroes: .specify/memory/constitution.md:65–116.
- Constitution VI/X require owner approval and a valid payable entity/rail: .specify/memory/constitution.md:118–128,173–192.
- Constitution VII/XIV/XV govern imagery, mobile clarity and truthful completion: .specify/memory/constitution.md:130–135,246–273.

## 2. Users & jobs-to-be-done
| Persona | JTBD | Pains | Trust needs |
|---|---|---|---|
| Guest physical buyer | Buy a configured jersey without an account wall | Missing personalisation, unclear delivery fee | Explicit total, opaque receipt link, no accidental sign-in |
| Signed-in member | Receive the correct existing tier pricing | Tier lookup failure silently repricing as Free | Server-resolved membership snapshot |
| Digital buyer | Claim or buy a file and access it securely | Parcel wording, inaccessible download | Delivery-type-specific status and ownership verification |
| Boost buyer | Know when an account unlock becomes active | Optimistic success before settlement | Paid event followed by persisted entitlement |
| Returning buyer | Track fulfilment and request help | Stale order view or expired session | Authoritative timeline and recoverable access |

## 3. Current state
| Observation | Source evidence | Evidence disposition |
|---|---|---|
| Public Store mounts Storefront in real/live mode | src/routes/_tabs.store.tsx:72–104 | Source verified; runtime unverified |
| Catalogue/PDP use a public projection | src/lib/store.functions.ts:25–42,64–81 | Source verified; deployed view predicates unverified |
| Power-ups have a catalogue visibility exception | src/lib/store.functions.ts:70–76 | QA hiding must test this path, not only catalog_visible |
| Guest route header describes single-variant entry | src/routes/checkout.guest.tsx:1–8 | Source verified; current multi-item behavior requires a focused probe |
| Guest route also declares CartLine[] and items[] | src/routes/checkout.guest.tsx:68–82 | R1 single-item statement is not sufficient proof of current limits |
| Checkout parent renders child routes through Outlet | src/routes/checkout.tsx:9–17 | Source verified; historical shadowing not asserted current |
| One writer validates quote hash and physical address | src/lib/commerce-order.server.ts:39–63 | Source verified |
| Signed-out Orders is explicitly restricted | src/routes/orders.tsx:46–65 | Source verified; D-055 historical pass in R1:351–359 |
| Success copy distinguishes download and account unlock | src/routes/checkout.success.tsx:112–151 | Source verified; PHD5-005/006 historical closure |
| Private download requires owner or guest proof | src/routes/api.store.download.$entitlementId.ts:1–15,42–69 | Source verified; concurrency requires DB proof |
| Receipt email delivery and genuine refund | R1:355–373; OL L080/L085 | UNVERIFIED / owner-gated, not certified |
| HitPay LIVE | REQ-PAY-06; ORL F3 | BLOCKED / owner; NO-GO retained |

## 4. Competitive & best-practice benchmark
Legend: present = documented/source present; partial = condition or unverified runtime; unknown = no supported claim. Symbols are intentionally replaced by words.
| Product or practice source | Supported benchmark | ILWIR assessment | Copy / reject |
|---|---|---|---|
| Shopify fulfillment API [1] | supportedActions determines legal operations; closed fulfillment orders cannot change | partial: buyer status has source implementations, provider proof incomplete | Copy state-driven capabilities; do not imply Shopify webhook guarantees from this page |
| Baymard checkout research [2] | Forced accounts, hidden costs and complicated checkout are documented friction | partial: guest entry and shared quote exist | Copy early total disclosure; do not import US study percentages as ILWIR baseline |
| Supabase authorization [3] | Grants and RLS jointly constrain client data; service role bypasses RLS | partial: server/private delivery exists | Copy explicit authorization before privileged reads |
| MCP tools specification [4] | Validate inputs, access controls, human confirmation for sensitive actions | partial: staff-mediated fixes affect buyer truth | Reject treating a preview or annotation as authorization |
| WooCommerce orders [5] | Pending payment, processing and completed are distinct; manual Refunded status need not return funds | partial: source states exist, provider refund unverified | Copy honest state distinction, never adopt Woo restock policy over printed-item rule |
| Medusa Admin [6] | Products/variants/collections support list search, filter and sort | partial: catalogue and product variants exist | Copy clear product identity and organization; public checkout parity not established by Admin guide |
| Stripe subscriptions [7] | Provider/invoice/subscription/entitlement are distinct lifecycle objects | partial: boost/membership state integrated with Store | Copy verified-entitlement presentation; Stripe-specific timing/status rules are not HitPay policy |
- Four product benchmarks are Shopify, WooCommerce, Medusa and Stripe; Supabase/MCP/Baymard add three technical/research practice rows.
- R2 competitor details outside this scope were not independently re-probed; no Shopee/Lazada runtime parity is asserted.
- Anti-pattern: fake reviews, fictional stock urgency, a provider redirect treated as paid, or email dispatch treated as inbox delivery.

## 5. Scope
### 5.1 In scope: 021
- QA/test products hidden from Store, direct PDP, reviews, search, wishlist-derived suggestions, feeds, sitemap and structured data.
- Preserve existing free/paid/physical copy and signed-out restrictions with regression evidence.
- Consume the cross-area per-request locale fix without rebuilding i18n here.
- Verify existing money and delivery behavior; change code only after a current, contained P0 defect is reproduced and admitted to 021.
### 5.2 Next: proposed 022-commerce-runtime-proof
- Genuine sandbox checkout/refund evidence, reservation concurrency, receipt retries and any verified kernel gaps remain owned by commerce proof.
- This future label is proposed, not an existing approved spec number.
### 5.3 Non-goals
- HitPay live cutover, new payment methods, changed refund policy, new membership discounts and XP engine changes.
- Multi-item guest-cart expansion until the actual current route behavior and owner need are resolved.
### 5.4 Parking lot
- Wishlists, recommendations and richer order tracking redesign beyond existing safeguards are future product work.
- Performance remediation for PHD5-004 belongs to a separate performance slice; 021 captures evidence, not a broad rewrite.

## 6. Key features
- Catalogue truth: one sanctioned public projection must exclude QA and draft content even when product-kind exceptions exist; cache and SEO layers must converge.
- Capability-based purchase: physical, download, free claim, external link and account unlock states derive from the existing capability contract, never product-name guesses.
- Immutable money: cart preview, checkout, provider request, receipt and refund basis consume the same server quote and reject a stale hash before payment.
- Personalisation: enforce existing uppercase ASCII/name-length/number policy and persist the accepted snapshot, without silently normalizing an incompatible saved bag line.
- Settlement visibility: show pending, paid and failed as different states; a return-page query parameter cannot create payment truth.
- Delivery recovery: isolate email/push failure from settled payment and give a buyer a safe order/receipt recovery path.
- Private downloads: verify current entitlement and ownership before issuing an expiring URL, keeping internal storage paths off public catalogue projections.

## 7. User flows
### Flow A: guest physical purchase
1. Open /store, select a real product, configure package/variant and required inputs, then choose Buy now.
2. Enter /checkout/guest, review server total and delivery data, then start the configured sandbox checkout.
3. Provider settlement reaches the webhook; the success view reads the order and explains the real next step.
4. Alternate: sign in during checkout; discard actor-bound quote state and resolve membership again without changing the accepted order snapshot.
5. Failure: stale quote, unavailable item or network error preserves nonsecret form input and requires a fresh authoritative summary.
### Flow B: member checkout
1. Open /cart, resolve tier and shipping, remove or repair invalid bag lines, then continue to /checkout.
2. Confirm the immutable quote, complete sandbox provider flow and read /orders after settlement.
3. Alternate: membership expires before quote acceptance; obtain a new quote and show the price change explicitly.
4. Failure: unresolved membership refuses quoting rather than silently treating the buyer as Free.
### Flow C: digital fulfilment and recovery
1. Read the paid/free-claim receipt; use /library when signed in or receipt download links with guest ownership proof.
2. Server checks status and limit, then returns a short-lived private URL.
3. Alternate: email has not arrived; retain the valid receipt access path and show dispatch/delivery status honestly.
4. Failure: revoked, expired or non-owner proof yields a safe denial and recovery action, never a public file URL.

## 8. Screen-by-screen UX spec
- Shared contract for every screen below: seven locales en/ms/id/tr/fr/ar/ur; translated visible labels and accessible names; Arabic/Urdu use logical spacing and SSR direction.
- Shared accessibility: minimum 44px targets, keyboard order matching visual order, focus-visible, labeled errors, AA light/dark contrast and reduced motion.
- Shared offline rule: read-only cached content must be labeled stale; do not queue payment creation, claims or downloads for background execution.
### /store — src/routes/_tabs.store.tsx:11–104
- Purpose/entry: public catalogue from tab or share; primary Open product; secondary search, sort and return navigation.
- 375px: heading, optional valid promotion, filters, product cards, bottom-safe-area; desktop: wider card grid and persistent filters without extra primary CTA.
- Components: Storefront, PromoBanner, MembershipInlineBanner and isolated ReportingErrorBoundary are imported at lines 2–8.
- Loading: product skeletons; empty: “No products match these filters” plus Clear filters; error: “Couldn't load the store” plus Retry.
- Restricted: hidden/draft/QA items never render; success: only eligible products; offline: stale read badge, purchasing disabled until revalidated.
- Copy/trust: truthful preorder and digital labels, no test product, no fake scarcity; localized MYR prices remain directionally isolated.
### /product/$slug — src/routes/_tabs.product.$slug.tsx:94–149,307–319
- Purpose/entry: shared or catalogue PDP; primary contextual Buy now / Claim / Sign in to buy; secondary gallery, reviews and Back to store.
- 375px: gallery, title, actual price, capability explanation, package/variant/input controls, delivery/refund notes, flush sticky bar; desktop: media/details columns.
- Components: ProductDetail imported at line 4; existing gallery/media/input components remain the implementation seam.
- Loading: stable media/control placeholders; empty: unavailable/not-found product with store link; error: retry without false sold-out copy.
- Restricted: paid account unlock for guests offers sign-in; success: validated selection; offline: display cached details but disable irreversible actions.
- Copy/trust: “Preorder” only when configured; no shipping promise for downloads; preserve one h1 and visible form labels in all locales.
### /product/$slug/reviews — src/routes/_tabs.product.$slug.reviews.tsx:1–46
- Purpose/entry: read product feedback from PDP; primary Return to product; secondary filter reviews.
- 375px: product identity, real count, filters and stacked feedback; desktop: summary beside list.
- Loading: review skeletons; empty: “No reviews yet”; error: retry; restricted: hidden product is unavailable, not an empty review list.
- Success: only real returned reviews; offline: cached feedback labeled stale, no submitted review queued; accessibility: filter labels and rating text.
- Trust/i18n: no fabricated aggregate rating; avoid claiming all reviews verified unless each has evidence; source condition for JSON-LD is at lines 45–46.
### /cart — src/routes/cart.tsx:6–18
- Purpose/entry: inspect bag; primary Continue to checkout; secondary edit personalisation, remove item and continue shopping.
- 375px: status banner, line cards, repairs, quote summary and fixed primary action; desktop: lines beside summary.
- Components: Cart, QueryErrorBoundary and CartBoundaryFallback; failure recovery must not silently clear all valid lines.
- Loading: quote skeleton; empty: “Your bag is empty” plus Browse store; error: “Couldn't update your bag” plus Retry.
- Restricted: unresolved account/tier blocks submission with explanation; success: valid authoritative quote; offline: preserve bag but disable submission.
- Copy/trust: identify exactly which legacy line needs Choose printing / Remove; prices and errors announce without moving keyboard focus unexpectedly.
### /checkout — src/routes/checkout.tsx:4–17
- Purpose/entry: signed-in checkout from bag; primary Pay the displayed total; secondary edit delivery and Return to bag.
- 375px: order summary, necessary delivery fields, method disclosure, policy, primary action; desktop: form and sticky summary columns.
- Components: Checkout; parent renders Outlet for /guest and /success rather than swallowing child content.
- Loading: quote and method placeholders; empty: bag recovery; error: preserve fields and Retry quote; restricted: sign-in or unresolved membership explanation.
- Success: provider checkout ready, not “paid”; offline: no provider creation; copy: “Payment not confirmed yet” when status is unknown.
- Trust/i18n/a11y: no disruptive upsell pop-up; expose all-in MYR amount before consent and announce changed totals politely.
### /checkout/guest — src/routes/checkout.guest.tsx:37–82
- Purpose/entry: public guest purchase from PDP; primary Pay the displayed total; secondary change selection and sign in voluntarily.
- 375px: item, minimal applicable contact/delivery fields, summary, sandbox method and pay action; desktop: two-column form/summary.
- Components: HitPayEmbed, CommerceQuoteSummary and guest personalisation draft imports at lines 18–35.
- Loading: auth-confirmation state at lines 55–65, never an empty bag flash; empty: missing variant with product/store action; error: retry without losing valid draft.
- Restricted: invalid/expired draft or account-bound product requires recovery; success: order/payment attempt persisted; offline: no order creation.
- Trust/i18n/a11y: no forced account claim; typing an email is not authentication; localize validation while retaining predictable LTR amounts/tokens.
### /checkout/success — src/routes/checkout.success.tsx:38–73,112–151
- Purpose/entry: provider return or valid guest receipt; primary contextual View order / Download / View account unlock; secondary receipt resend and support.
- 375px: authoritative payment state, order reference, immutable summary, fulfilment next step, delivery status; desktop: summary with actions panel.
- Components: ReceiptStatusIndicator, CommerceQuoteSummary and usePaidOrderBoostSync imported at lines 10–34.
- Loading: checking payment, not confirmation animation; empty: missing order with safe recovery; error: “Couldn't confirm payment” plus Retry status.
- Restricted: missing owner/token proof reveals no private order; success: actual paid/free-claim truth; offline: “Status unavailable offline”, never manufacture paid.
- Trust/i18n/a11y: distinguish receipt dispatch from delivery; do not leak guest token to analytics/referrers; status changes announced without focus theft.
### /orders — src/routes/orders.tsx:31–65
- Purpose/entry: account order history; primary Open order details; secondary support and eligible download links.
- 375px: Back, heading, state, order cards/timeline and actions; desktop: constrained list with readable metadata, not dense unexplained UUIDs.
- Components: OrderListSkeleton, OrderTimeline, OrderStatusTrack, OrderActions and AuthLapseEmpty imported at lines 12–19.
- Loading: skeleton while identity settles; empty: authenticated zero orders plus Browse store; error: retry; restricted: sign in, not “no orders”.
- Success: recorded fulfilment progression; offline: last-known label and no mutation; copy/i18n: dates localized, references readable, shipping only for physical lines.
### /library and /api/store/download/$entitlementId — src/routes/library.tsx:15–61; src/routes/api.store.download.$entitlementId.ts:39–69
- Purpose/entry: owned downloads from profile/receipt; primary Download selected file; secondary Return to store or sign in.
- 375px: heading, access state, file cards and limits; desktop: wider file list; API endpoint has no invented standalone screen.
- Components: existing library list and getLibraryDownloadUrl; user tokens are not passed through ordinary unauthenticated links.
- Loading: file skeleton; empty: “No downloads yet”; error: retry; restricted: sign-in/expired/revoked explanation with safe support path.
- Success: expiring URL issued after authorization; offline: no minting; trust: private storage and anti-enumeration 404; labels include file purpose, not raw storage path.

## 9. Design preferences
- Preserve obsidian/gold/emerald tokens; gold highlights one primary action, emerald denotes verified success, not unknown payment.
- Use readable existing typography, 4/8px spacing rhythm and motion no longer than 200ms; reduced-motion removes decorative transitions.
- Product imagery must follow Constitution VII, including covered knees; do not generate substitute sacred content.
- Light mode must pass AA, sticky controls respect safe areas, and money flows contain no interruptive promotional pop-ups.

## 10. Functional requirements
| ID | Requirement (MUST/SHOULD) | Priority | Source (ledger/finding) | Acceptance (Given/When/Then) | Release |
|---|---|---|---|---|---|
| BUY-FR-01 | MUST exclude QA/test products from every public projection | P0 | REQ-STR-04; C7; 021 FR-007 | Given a hidden QA physical item and QA power-up, When every public entry is queried, Then neither identity, media nor JSON-LD leaks | 021 |
| BUY-FR-02 | MUST preserve distinct loading/empty/error/restricted/success/offline states | P0 | OL L086; PHD5-005/006; D-055 | Given a failed or unauthorized read, When a view settles, Then it never reports genuine zero inventory/orders | 021 regression; new redesign next |
| BUY-FR-03 | MUST use immutable server quote/hash across money path | P0 | REQ-STR-07; OL L057/L159 | Given stale client totals, When an order is submitted, Then it refuses before payment and offers a fresh quote | next: existing contract verification |
| BUY-FR-04 | MUST require genuine provider settlement for paid state | P0 | ORL F1/F2; C3; OL L060/L088 | Given return navigation without verified settlement, When receipt opens, Then it remains pending rather than paid | next: runtime proof; no blanket 021 rewrite |
| BUY-FR-05 | MUST apply reservation consume/release at most once | P0 | OL L071–L077/L101 | Given competing final-stock orders and retries, When settlement/expiry races, Then stock and holds stay valid and paid orders are protected | next |
| BUY-FR-06 | MUST preserve guest ownership and actor-change boundaries | P0 | REQ-STR-14; OL L070/L078 | Given another account or wrong guest token, When order access is attempted, Then private order data is refused | next verification; existing policy |
| BUY-FR-07 | MUST freeze valid personalisation and identify invalid old lines | P1 | REQ-STR-06/17 | Given an old invalid name/number line, When checkout is attempted, Then that line offers repair/remove and cannot silently block valid lines | next verification |
| BUY-FR-08 | MUST separate payment and receipt/download/boost fulfilment | P0 | REQ-PAY-04; REQ-MEM-05/07; C5 | Given settled payment and failed email, When the receipt renders, Then payment stays paid and delivery is separately retryable | next verification |
| BUY-FR-09 | MUST authorize private downloads against current entitlement | P0 | REQ-STR-03; OL L163 | Given revoked entitlement or exhausted limit, When download is requested, Then it denies without public storage exposure | next verification |
| BUY-FR-10 | MUST retain sandbox-only mode and owner cutover | P0 | ORL F3; REQ-PAY-01/05/06; REQ-PRC-04 | Given incomplete live configuration, When checkout is requested, Then no live payment request is created | 021 guardrail |
| BUY-FR-11 | MUST preserve actual free/download/physical purchase copy | P0 | PHD5-005/006; D-321 | Given free claim or file purchase, When action/receipt renders, Then it promises neither paid checkout nor parcel shipping incorrectly | 021 regression |
| BUY-FR-12 | SHOULD verify accessible first-paint locale and buyer funnel | P1 | PHD5-003; OL L030/L087/L124/L125/L133 | Given each supported locale and theme, When buyer routes render, Then labels/direction match and keyboard checkout remains usable | 021 locale dependency; full parity next |
| BUY-FR-13 | MUST preserve refund and never-restock-printed policy | P0 | REQ-STR-12/13; OL L085 | Given printing started and an approved sandbox refund, When refund settles, Then financial reconciliation occurs without returning printed stock | next; owner-approved proof |

## 11. Non-functional requirements
- Security: owner/token authorization occurs before privileged order or download reads; server secrets never reach browser bundles [3].
- Privacy: minimize contact fields and token logging; PDPA review is an owner/legal gate, not a declaration of certified compliance.
- Proposed performance targets: p75 LCP ≤2.5s, INP ≤200ms and CLS ≤0.1 on mobile measured by route/cohort; baseline UNVERIFIED.
- Proposed settlement target: UI reflects confirmed server settlement within 10s p95 of webhook commit; provider delivery delay is measured separately.
- SSR: per-request locale and deterministic initial states; no browser storage access in first server render; shared auth/i18n work owns the seam.
- Idempotency: one financial/stock/entitlement effect per stable order/provider event; retries are not additional purchases or fresh mutation-success audits.
- Observability: correlate order, quote hash, provider event and delivery job without storing credentials or bearer/guest tokens in telemetry.
- Accessibility: WCAG 2.2 AA with manual keyboard/screen-reader checks; automated axe alone is not a full accessibility claim.

## 12. Data & technical design
- Existing orders fields include commerce_quote, currency, payment_mode, member_tier_snapshot, reservation flags and total_cents: src/integrations/supabase/types.ts:5359–5409.
- Existing order_items include variant_id, line_key, customer_input_snapshot, package_snapshot and printing_started_at: src/integrations/supabase/types.ts:5242–5259.
- Product/variant type blocks exist at src/integrations/supabase/types.ts:6853,6969; database runtime schema remains separately unverified.
- The quote contract carries delivery_method, inventory_policy, membership_snapshot and quote_hash: src/lib/commerce-quote.ts:9–34,83–110.
- createQuotedOrder is the shared writer and explicitly refuses a mismatched hash: src/lib/commerce-order.server.ts:39–63.
- Guest payment start checks order_id plus guest_token and null user ownership: src/lib/guest-checkout.functions.ts:146–162.
- Digital delivery names store-digital and a 600-second signed URL TTL: src/lib/store/digital-delivery.server.ts:29–36.
- 021 change shape: repair catalogue data first under owner approval; prove all projection predicates including the power-up exception before adding a durable test classifier.
- Do not delete history to hide QA products; archive/hide policy and MCP safe deletion are specified in PRD 08.
- No migrations are authored or applied by this analyst; later schema proposals require forward-only idempotence, lock_timeout ≤8s and owner application.

## 13. Edge cases & alternative scenarios
1. Two buyers request the last physical unit: atomic reservation admits only available quantity, not both optimistic carts.
2. Provider retries the same event: payment, stock, receipt job and entitlement do not duplicate.
3. Payment arrives after reservation expiry: reconciliation follows existing policy; never silently oversell or cancel a verified paid order.
4. Refund arrives before delayed paid notification: preserve authoritative final financial state and do not reactivate revoked access.
5. Printed jersey refunded: no stock restock, even after a retry or staff refresh.
6. Guest signs in as an unrelated account: token possession does not silently assign another buyer's history.
7. Guest token expires: deny safely and provide verified email/support recovery, without exposing order existence to strangers.
8. Membership read fails: refuse member quote, not default-to-Free pricing.
9. User changes locale after entering personalisation: preserve normalized snapshot and validation while changing labels only.
10. QA power-up is catalog_visible=false but special projection includes it: eligibility filter must still exclude it.
11. Deleted product retains historical order line: render snapshots rather than dereferencing missing live title/media.
12. Slow provider return with no webhook: show pending plus retry/status help, not “paid” or automatic second payment creation.
13. Download limit has concurrent final requests: permit only the configured remaining allowance; prove against DB, not mocked JS counters.
14. Offline double tap: no deferred payment creation; reconnect requires an explicit status check before another attempt.
15. Asia/Kuala_Lumpur midnight/prayer-time notification hold: display local date consistently while settlement deadlines remain UTC instants; never alter financial truth.
16. Empty catalogue caused by service error: error/retry differs from a genuine empty result and never invents product availability.

## 14. Dependencies
- PRD 08 owns product lifecycle, staff fulfilment, signed digital upload and durable mutation audit.
- PRD 09 owns tier truth, valid recurring rails and boost entitlement; buyer quote consumes its authoritative seam.
- PRD 10 owns exact admin reconciliation totals and role inheritance; notifications must include deduplicated admin/super_admin recipients.
- Shared auth/i18n owns PHD5-003; release lane owns build identity, CI hygiene and owner-only Publish.
- HitPay sandbox configuration, an approved QA session and provider dashboard access are BUY-G2/G3 gates, not presumed available.

## 15. Metrics
| Metric | Source / instrumentation status | Proposed target and method |
|---|---|---|
| North Star: verified fulfilled sandbox buyer journeys | orders and order_items exist at types.ts:5242,5359; current successful count UNVERIFIED | 100% of approved physical/download/boost journeys reach their intended persisted fulfilment, each reported separately |
| Public QA exposure | sanctioned catalogue read exists at store.functions.ts:25–42; cross-surface exposure event not established | 0 exposed QA identities across ten post-publish sweeps |
| Money agreement | quote fields exist at commerce-quote.ts:83–110 | 0 cent discrepancies over nine surfaces per approved test case |
| Settlement reflection delay | correlated browser timing instrumentation UNVERIFIED, proposed | p95 ≤10s from webhook commit, not from provider card submission |
| Funnel progression | commerce-events.ts:62–78 declares view_item/add_to_cart/begin_checkout/purchase | Establish consent-aware baseline first; no fabricated conversion uplift target |
| Delivery reliability | R1:357–373 reports receipt uncertainty/failed jobs | 100% approved tests have explicit delivered/failed/pending outcome; no silent success |
| Privacy/audit guardrail | digital-delivery.server.ts:17–27 documents decision events | 0 leaked bearer/guest/signed-upload tokens; failures stay distinguishable from absence |

## 16. Risks
| Risk | Likelihood × impact | Mitigation |
|---|---|---|
| Simulator mistaken for genuine provider proof | High × High | C3 provenance field and independent dashboard/webhook evidence |
| Test data survives in feed/cache/PDP exception | High × High | Cross-surface negative tests including power-ups, invalidate affected caches |
| Broad 021 rewrite destabilizes pricing | Medium × High | Verification-first, narrow trust fix, commerce runtime work next |
| Paid state depends on email success | Medium × High | Preserve decoupled settlement and delivery outcomes |
| False empty from auth/RLS | High × High | Authority-aware states and denied-side live probes |
| Unapproved live money or deletion | Low × High | Explicit per-action owner gates and sandbox host assertions |

## 17. Open questions / owner decisions
- BUY-G1: owner approves exact QA product IDs and hide/archive operation; do not ask again whether public QA exposure is acceptable (021 already says no).
- BUY-G2: approve one bounded sandbox purchase/replay/refund matrix, amount and QA identities before execution; ORL F1/F3, OL L103/L169.
- BUY-G3: owner verifies webhook endpoint/salt match without disclosing values; C3 and OL L060–L063 remain unproven.
- BUY-G4: confirm Plus Store discount policy only if source/runtime differs; C15 does not authorize merging league and Store discounts.
- BUY-G5: decide future multi-item guest-cart scope after current route probe; R1's single-item description conflicts with items[]-capable source, not a proven missing feature.
- BUY-G6: owner-only Publish/migration/live-key gates remain; C12 identity must be re-probed; LIVE stays NO-GO.
- C5 receipt/outbox claims require inbox/device evidence; C7 catalogue DONE is superseded by later exposure evidence; C14 local tests do not close live locale defects.

## 18. Ledger traceability
Each mapping is a requirement disposition, not a declaration that the historical checkbox is now closed.
| Ledger row(s) / finding | Destination and disposition |
|---|---|
| ORL F1 | BUY-FR-04; genuine sandbox proof next, R5 repeat retained |
| ORL F2 | BUY-FR-04/08; accepted state follows persisted truth |
| ORL F3 | BUY-FR-10; owner-only live keys explicitly outside 021 |
| REQ-STR-01 | BUY-FR-04/10; sandbox proof not simulator certification |
| REQ-STR-02 | BUY-FR-03/05; “Shopify-grade” becomes testable contracts |
| REQ-STR-03 | BUY-FR-08/09/11; capability-specific delivery |
| REQ-STR-04 | BUY-FR-01; 021 QA exclusion, C7 |
| REQ-STR-05 | BUY-FR-07; preserve actual flagship media, no invented assets |
| REQ-STR-06 | BUY-FR-07; personalisation snapshot |
| REQ-STR-07 | BUY-FR-03; server quote |
| REQ-STR-08/09/10 | PRD 08/10 own admin UI/totals; BUY-FR-08 verifies buyer consistency |
| REQ-STR-11 | BUY-FR-11/12; retain gallery and accessible PDP |
| REQ-STR-12 | BUY-FR-13; never restock printed items |
| REQ-STR-13 | BUY-FR-13; store_manager authority preserved, PRD 08 owns control |
| REQ-STR-14 | BUY-FR-06; guest proof |
| REQ-STR-15 | BUY-FR-08; authoritative progression |
| REQ-STR-16/17 | BUY-FR-07/11/12; sticky bar and invalid saved lines |
| REQ-PAY-01/02/03/04/05/06 | BUY-FR-03/04/08/10; each rail, currency, replay and delivery claim tested independently |
| REQ-MEM-03/05/07 | BUY-FR-03/08; PRD 09 owns entitlements |
| REQ-NOT-01/02/03 | BUY-FR-08; notifications area owns provider/inbox/device proof |
| REQ-UUX-01/02/03/04; ORL J1/J3 | BUY-FR-12; R6/R11 retained; broad redesign next |
| REQ-PRC-01/02/03/04 | All gates; no Lovable agent, no fabricated pass, preserve ledger, sandbox only |
| OL L004/L008 | BUY-FR-04/08/13; owner-approved sandbox and real-device portions remain separate |
| OL L009 | BUY-FR-06/08; guest support-trigger migration owner-gated, not reauthored |
| OL L043 | BUY-FR-09; historical upload proof is unverified, PRD 08 owns upload creation |
| OL L047/L048 | BUY-FR-13/10; reuse existing refund adapters; no rail fallback invention |
| OL L057 | BUY-FR-03; count suspicious paid totals and distinguish legitimate zero claims |
| OL L060 | BUY-FR-04; genuine content-type/signature-shape evidence |
| OL L061 | BUY-FR-10; endpoint salt match, no secret output |
| OL L062/L063 | BUY-FR-04; verify configured webhook/topic behavior; do not assume unknown topics settle orders |
| OL L068/L069 | BUY-FR-03; amount-code and first-purchase runtime fixtures |
| OL L070 | BUY-FR-06; guest path on frozen SHA |
| OL L071/L072/L073/L074/L075/L076/L077 | BUY-FR-05; each null-owner/reserve/TTL/retry/consume/release assertion independently recorded |
| OL L078/L079 | BUY-FR-03/04/06; member pricing and duplicate webhook proof |
| OL L080 | BUY-FR-08; email delivery remains unverified until observed |
| OL L081/L082 | BUY-G2 and PIP P0/P3; fixtures before targeted test spend, no broad rerun |
| OL L083 | BUY-FR-12 metrics; remeasure matching SHA, not stale TTFB |
| OL L084 | PIP verification report; skill usage is a process report, not a buyer feature |
| OL L085 | BUY-FR-13; provider refund half owner-gated |
| OL L086/L087 | BUY-FR-02/12; reconcile duplicate states row using real negative controls and manual a11y |
| OL L088/L089/L090 | BUY-FR-04/05; configuration and sweeper hypotheses remain distinct |
| OL L091 | BUY-FR-12; local environment failure is not browser hydration proof |
| OL L092 | PRD 08 owns approved voiding; BUY-FR-08 forbids unrequested cleanup |
| OL L095 | BUY-G6; all seven green-light assertions required; no subset certification |
| OL L096/L097 | Shared app shell owns navigation; buyer verifies 44px targets, no shell redesign here |
| OL L098 | BUY-FR-03; duplicate discount parent reconciled, not rebuilt |
| OL L101/L103 | BUY-FR-05 and BUY-G2; concurrency and frozen-SHA matrix |
| OL L124/L125/L133 | BUY-FR-12; translated accessible labels, RTL and light-mode future owner scope |
| OL L130/L141 | BUY-FR-01/04; catalogue SEO and owner-gated CUJ-6 |
| OL L158/L159/L160/L161 | BUY-FR-03/04/06; first real webhook, nine money surfaces, imported product and sandbox runbook |
| OL L162 | Non-goal: live cutover belongs to owner-approved future release |
| OL L163/L165/L168/L169/L194 | BUY-FR-02/04/06/13; existing real-browser and sandbox journey obligations |
| OL L174/L175 | BUY-FR-08; duplicate notification coverage maps reconciled by notification owner |
| OL L177/L179/L182/L183 | PIP acceptance matrix and six-claim honest completion; do not close on document existence |
| OL L186/L189/L190 | BUY-FR-01/11/12; product SEO, no Playbook interruption, hydration regression evidence |
| PHD5-003/004/005/006; F-004/007/012 | BUY-FR-01/02/11/12; latency improvement next, historical fixed copy reverified |
| D-055/276/321/341; C3/C5/C7/C12/C14/C15 | BUY-FR-01/04/08/11/12 and gates; contradictions retained with provenance |
| R5/R6/R7/R11/R13 | Real order, contrast, device push, Back navigation and approved QA cleanup remain traceable, not new implicit authorization |

## 19. Sources
- [1] Shopify official developer documentation, fetched 2026-10-17: https://shopify.dev/docs/apps/build/orders-fulfillment/order-management-apps/build-fulfillment-solutions . Verified passages: supportedActions and closed fulfillment orders; not a webhook-reliability source.
- [2] Baymard official research, fetched 2026-10-17: https://baymard.com/lists/cart-abandonment-rate . Used qualitatively; its population, figures and conversion estimates are not ILWIR baselines.
- [3] Supabase official documentation, fetched 2026-10-17: https://supabase.com/docs/guides/database/postgres/row-level-security . Verified grants/RLS and service-role passages.
- [4] MCP official versioned tools specification, fetched 2026-10-17: https://modelcontextprotocol.io/specification/2025-06-18/server/tools . Page labels this an older version; no claim that it is latest.
- [5] WooCommerce official order statuses, fetched 2026-10-17: https://woocommerce.com/document/managing-orders/order-statuses/ . Pending/processing/completed and manual-refund caveat documented; ILWIR printed-stock policy is unchanged.
- [6] Medusa official Admin products guide, fetched 2026-10-17: https://docs.medusajs.com/user-guide/products . Product/variant/collection management and search/filter/sort only; no public checkout behavior inferred.
- [7] Stripe official subscription lifecycle, fetched/re-fetched for exact passages 2026-10-17: https://docs.stripe.com/billing/subscriptions/overview . Payment/subscription/entitlement distinctions, not a claim that ILWIR uses Stripe or shares its timing rules.
- research/_prd-pip-standard.md:9–23,25–117 governs document structure, evidence and release boundaries.
- research/_brief.md:3–18,28–53 supplies recorded environment and owner gates; stale membership priors are not adopted.
- research/R1-user-evidence.md:336–433,641–693 supplies buyer/staff evidence, repeat requests and contradictions.
- research/R2-competitive-consumer.md:8–12,490–569 is a reference index, not independent revalidation of every competitor.
- research/R3-commerce-admin-mcp.md was not found in the research directory inventory on 2026-10-17; no R3 content is claimed or fabricated.
- External retrieval record: all four official URLs returned usable content through WebFetch; initial Shopify/Supabase summaries ambiguously said “no live retrieval”, so each was fetched again for exact page passages. No unresolved retrieval failure for the cited passages; runtime product behavior was not tested.
- Local source/type citations prove code shape only. No live DB, credential file, real user private data or provider mutation was accessed during authorship.
