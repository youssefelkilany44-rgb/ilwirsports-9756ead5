# PRD 09 — Membership + boosts (BRD + PRD)
Version 2.0 · 2026-10-17 · Status: partial · Owning specs: 006, 011, 012, 016, 018, 019, 020, 021, tier-ranker · Owner gates: MEM-G1–G7
Live baseline: e9d1a328 (recorded evidence, not a new runtime probe) · Supersedes: older membership draft only after source reconciliation below.
Evidence root: D:/app/ilwirsports2/_codex_work/phase-c-0929/. This document changes no application, migration, git state or billing configuration.

## 0. TL;DR (5 lines max)
- Last verified evidence and source pricing: Free RM0; ILWIR+ RM12/120, Pro RM29/290, Elite RM59/590 monthly/yearly; current runtime UNVERIFIED.
- NULL HitPay plan IDs alone are NOT a blocker: inspected code creates ad hoc recurring billing using amount/cycle/currency.
- Preserve current payment policy; fail closed only when no valid configured recurring rail exists or a specific safety/authorization check fails.
- Label every unbuilt perk “Coming soon” on every surface, remove charitable pledge implications and retain free/private worship.
- Re-run B/C/E honestly; D is BLOCKED without actual Pro identity; boosts activate only from authoritative paid entitlement.

## 1. Business context (BRD)
### 1.1 Problem statement
- Members must distinguish real current benefits, future features, billing state and payment readiness.
- R1:437–481 records conflicting prices, contradictory plan-ID rules, unbuilt host perks and unproven signed-in rechecks.
- ORL F1/F2 and REQ-MEM-01–07 bind paid entitlement to trustworthy checkout, period-end cancellation and prompt boost visibility.
- No active subscriber count, churn baseline or revenue projection was measured in this task; all are UNVERIFIED.
- Incorrectly disabling valid ad hoc recurring billing would be a regression, not a trust fix.
### 1.2 Business objectives
- Proposed honesty objective: 100% of advertised unbuilt perk references carry an explicit future status and no unbuilt-only purchase promise.
- Proposed recurring correctness objective: all valid plan-backed and ad hoc sandbox cases pass readiness/checkout/replay controls; invalid rails create zero provider requests.
- Proposed entitlement objective: 100% approved paid-boost tests have one persisted grant and visible authoritative state within the defined observation target.
### 1.3 Why now / unlock / cost of not doing
- 021 explicitly includes honest paid-tier states and corrected B–E assertions.
- Success/playbook copy contains separate static benefit lists, so correcting only the pricing page leaves misleading post-purchase claims.
- The cost of an unsupported plan-ID-only gate is blocking valid recurring purchases and confusing policy with provider configuration.
### 1.4 Constraints
- Constitution I/IV/XV: source, provider, membership row, browser and receipt delivery are independent evidence: .specify/memory/constitution.md:35–48,85–96,257–273.
- Constitution II: Store discounts use server quote; membership work cannot introduce inline Store arithmetic: constitution.md:50–63.
- Constitution III/V/VIII: private ownership, unknown ≠ Free, safe failure and current authoritative entitlement: constitution.md:65–116,137–151.
- Constitution VI/X: owner-only migrations/Publish/live keys; paid doors require a configured payable rail, not a mandatory provider plan object: constitution.md:118–128,173–192.
- Constitution VII/XIV: modest imagery, one primary action and accessible premium styling: constitution.md:130–135,246–255.
- Worship remains universally free/private; no charity pledge is reintroduced as a future perk.

## 2. Users & jobs-to-be-done
| Persona | JTBD | Pains | Trust needs |
|---|---|---|---|
| Free player | Understand genuinely available upgrade value | Conflicting price lists and unbuilt promises | Accurate prices, availability and no forced paywall |
| Plus member | See active identity/hosting features and upgrades | Static marketing confused with entitlement | Current tier, built status and period-end truth |
| Pro/Elite member | Use purchased benefits and manage renewals | Same-tier click, failed cancellation or unclear discounts | No unintended cancellation/second subscription |
| Boost buyer | Observe paid account unlock immediately | Cached “no boost” or false activation | Pending/active/delayed distinction backed by row |
| Billing support admin | Reconcile provider/intents/membership history | Missing account fixture and incomplete history | Scoped authority, exact audit, no manual paid shortcuts |

## 3. Current state
| Observation | Inspected evidence | Disposition |
|---|---|---|
| Price source contains 12/29/59 and 120/290/590 | src/lib/membership-perks.ts:27–37 | Source verified; runtime unverified |
| Seed agrees in cents | supabase/migrations/20260614203132_2cc0e298-6440-48a4-9827-031b51d2f2b3.sql:88–100 | Migration text verified, not proof of current applied DB |
| R1 reports later live DB/page agreement | research/R1-user-evidence.md:461–466 | Last evidence, not fresh runtime claim |
| Tier catalog read includes optional plan IDs and validates active/amount | src/lib/membership-billing.functions.ts:445–470 | Source verified |
| No-plan branch sends amount/cycle/currency | src/lib/membership-billing.functions.ts:688–707 | NULL-only block would contradict code |
| Provider POST is lease/recovery controlled | src/lib/membership-billing.functions.ts:472–489,678–684,737–739 | Source verified; actual provider proof separately required |
| Same active tier returns already_subscribed | src/lib/membership-billing.functions.ts:532–539 | Preserve; F-008 historical bug not assumed present |
| Unknown membership returns tier:null, not confirmed Free | src/hooks/use-membership.ts:10–13,36–60,103–116 | Source verified |
| UNBUILT_PERKS includes five host ranking keys and other future features | src/lib/membership-perks.ts:168–209 | Source verified; no proof tier-ranker is shipped |
| Success has static unlocked strings for unbuilt features | src/routes/membership.success.tsx:89–115,398–404 | Source inconsistency verified; current visible runtime unverified |
| Playbook finale says “live” plus Featured | src/routes/membership.playbook.tsx:45–65 | Source inconsistency, not evidence of implemented host ranking |
| Membership head still refers to giving | src/routes/membership.tsx:59–72 | Source copy risk; inspect all metadata, not only visible cards |
| Billing guest query guard exists | src/routes/membership.billing.tsx:73–92 | PHD5-007 historical fix preserved |
| Paid boost sync invalidates/polls | src/components/store/BoostBanner.tsx:23–41,73–113,121–143 | Source verified; 5s polling is not measured activation SLA |
| Boost read keeps store/membership source | src/lib/store-boosts.functions.ts:12–43 | Source verified; database trigger comment not live trigger proof |
| Lifecycle history is limited/intents-based | src/lib/membership-lifecycle-runtime.functions.ts:58–94 | Do not claim complete member-visible lifecycle history |

## 4. Competitive & best-practice benchmark
Legend: documented/source present, partial/unverified, unknown; evidence statuses replace decorative checkmarks.
| Product or practice source | Verified behavior/principle | ILWIR comparison | Adopt / avoid |
|---|---|---|---|
| Baymard checkout [1] | Hidden costs/forced accounts/checkout complexity are documented friction | partial: data-driven price plus authenticated recurring billing | Show cycle/amount/cancellation before consent; no invented conversion baseline |
| Shopify fulfillment state model [2] | Record state determines supported actions | partial: already_subscribed and cancellation states exist | Same-tier action goes to management, not a destructive hidden switch |
| Supabase RLS [3] | Grants and RLS both matter; privileged server access bypasses RLS | partial: own-membership reads and admin seams exist | Verify ownership and role before privileged billing data |
| MCP tool safety [4] | Validate inputs and confirm sensitive operations | partial: connector can read account benefits | No connector text or read result authorizes subscription/reset |
| Stripe subscriptions [5] | Initial payment, subscription status and active entitlements are distinct; end-of-cycle cancellation supported | partial: ILWIR has recurring intent/entitlement and period-end controls | Copy clear lifecycle presentation, not Stripe-specific 23h timing or new HitPay rules |
| WooCommerce orders [6] | Paid processing/fulfilled and manual-refunded states are distinct | partial: Store boost activation follows confirmed payment/grant | No local status alone proves provider refund or entitlement reversal |
| Medusa Admin catalogue [7] | Products/variants/collections support search/filter/sort | partial: membership/boost product configuration is separate from billing state | Organize benefit-product records clearly; catalogue status is not subscription eligibility |
- Four product benchmarks are Shopify, Stripe, WooCommerce and Medusa; Baymard/Supabase/MCP add three practice rows, not identical Malaysian membership offers.
- External references do not verify HitPay plan availability or ILWIR entitlement state; only inspected code establishes the ad hoc branch.
- Anti-pattern: “Coming soon” charity still implies a pledge; future benefits must not be presented as already unlocked after payment.
- Anti-pattern: treating a manual nonrecurring receipt rail as automatically equivalent to a recurring subscription configuration.

## 5. Scope
### 5.1 In scope: 021
- Correct price/availability assertions and honest unresolved/paid-tier states without changing prices or current policy.
- Apply built/unbuilt truth consistently to membership, overview, success, playbook, profile/Store entry banners and metadata.
- Preserve guest billing guard, same-tier safety and source-aware boost presentation through regression verification.
- Correct the 021 NULL-plan-only premise in requirements/acceptance; enable no new provider rail and block only invalid configured recurring paths.
- Verify B (Free), C (Plus), E (perk honesty), with D explicitly BLOCKED without Pro account.
### 5.2 Next: proposed 024-membership-lifecycle-proof
- Full renewal/cancel/grace/expiry/refund/device receipt runtime matrix, lifecycle history improvements and built host-ranking work.
- Proposed numbering is a handoff label, not an approved existing spec.
### 5.3 Non-goals
- Price changes, mandatory HitPay plan IDs, new manual recurring billing, live-key cutover, new Plus discount and XP formula rewrite.
- Shipping tier-ranker merely by removing UNBUILT keys; making worship paid; restoring Barakah Fund in any form.
### 5.4 Parking lot
- Host discovery ranking and member-visible full lifecycle timeline require their own schema/runtime evidence and owner decision.
- Loyalty experiments and promotional annual savings copy remain future unless derived exactly from current verified tier prices.

## 6. Key features
- Price truth: use last evidence RM12/29/59 monthly and RM120/290/590 yearly as documented reference, re-probe current tier table before any production price assertion.
- Recurring readiness: evaluate valid tier/positive price/currency, actual configured recurring provider credentials/mode and supported contract; optional plan ID chooses plan-backed versus ad hoc payload.
- Perk truth: built eligibility and built availability are separate checks; hasPerk alone is not proof a feature is implemented.
- Tier state: unknown/loading/error does not display Free/current-paid identity; resolved membership uses authoritative effective tier and period.
- Billing control: current tier opens management; cancellation follows existing provider-first protection and retains access until period_end.
- Boost visibility: a settled order triggers cache invalidation and bounded pending observation; actual active row, expiry and source determine display.
- Membership/Store discounts: preserve distinct Store 5%/10% versus competition 10%/25% policy until explicit source/owner reconciliation; no universal combined percentage.
- Staff reset: existing test-reset/manual grant controls require current authority, reason, affected account and audit; never substitute them for proving a genuine purchase.

## 7. User flows
### Flow A: Free → paid recurring
1. Open /membership, resolve real tier/price/rail readiness and distinguish built benefits from Coming soon.
2. Select monthly/yearly; show amount, recipient, recurring nature, cancellation and next step before explicit checkout action.
3. With plan ID use configured plan; with NULL plan ID use validated amount/cycle/currency ad hoc recurring path if configured and valid.
4. Provider confirms authoritative outcome; /membership/success verifies owned intent/provider and current entitlement before active identity.
5. Failure: no valid configured recurring rail shows unavailable without creating intent/provider side effects beyond existing safe policy; invalid/uncertain provider outcome reconciles, not blind re-POST.
### Flow B: existing member manages
1. Read current tier, period end and renewal state; choose Manage billing, not subscribe again to same active tier.
2. Confirm cancellation; existing runtime cancels provider before claiming auto-renew off and retains period-end entitlement.
3. Alternate: re-subscribe after previous expiry using current lease/idempotency seam; switch tier follows existing provider-retirement contract.
4. Failure: provider cancellation cannot be confirmed; show unchanged/pending reconciliation and never falsely say future charges are disabled.
### Flow C: paid boost
1. Open an eligible boost PDP, authenticate if required and review exact product/capability terms.
2. Complete approved sandbox payment; receipt initially shows activating until a real grant is returned.
3. Refresh profile/banner with source-aware row; if delayed, offer explicit status retry/help without awarding boost client-side.
4. Alternate: a higher existing boost is active; display actual selected boost/source without inventing stacking or consuming another grant.
5. Failure: network/read error must not become “No boost”; expiry compares server instants and the locked XP engine remains unchanged.

## 8. Screen-by-screen UX spec
- Every screen: seven locales en/ms/id/tr/fr/ar/ur, SSR locale/direction, translated labels/errors and accessible names, logical spacing and LTR-isolated money/references.
- Every screen: 44px minimum targets, visible focus, one primary CTA, AA light/dark contrast, keyboard/screen-reader order and reduced-motion option.
- Offline: show clearly stale read-only state; never queue recurring creation/cancellation, staff grant or claim for background execution.
### /membership — src/routes/membership.tsx:59–76,87–110
- Purpose/entry: compare real tiers from profile/Store/banner; primary contextual Choose tier / Manage current plan; secondary cycle switch, benefit detail and Back.
- 375px: current status, monthly/yearly toggle, stacked tier cards, built/future benefit details and FAQ; desktop: comparison grid with one primary decision per card context.
- Components: SecureCheckoutHandoff, TiltCard, AvatarTier and membership hook; use existing tokens rather than new pricing formula.
- Loading: tier/rail skeleton, no Free claim; empty: resolved Free and upgrade options; error: “Couldn't load membership status” plus Retry.
- Restricted: public comparison may remain visible but purchase asks sign-in; unavailable: no valid recurring rail with honest reason; success: current tier and valid selected recurring option.
- Offline: stale price reference with checkout disabled until revalidated; no hardcoded plan-ID-null-only unavailable state.
- Copy/trust: “Coming soon” on unbuilt rows; remove giving/charity implications from head and hero; exactly one h1 per rendered route.
### /membership/overview — src/routes/membership.overview.tsx:26–46
- Purpose/entry: understand usable benefits after purchase or from membership; primary Open selected built feature; secondary billing and tier comparison.
- 375px: current tier/status, built benefit cards with real destination, future rows clearly separated; desktop: grouped two-column guide.
- Loading: status/card skeleton; empty: resolved Free explanation plus View plans; error: retry; restricted: sign in without assuming Free.
- Success: actual eligible built benefits and source; offline: stale guide only, no monetary action; future rows have no fake operational link.
- Trust/i18n/a11y: labels include benefit status, not color alone; the GUIDE's static wording at lines 44–62 cannot override UNBUILT_PERKS.
### /membership/success — src/routes/membership.success.tsx:48–61,89–115,398–404
- Purpose/entry: recurring provider return; primary contextual Continue to real account feature; secondary Billing/receipt status and Retry verification.
- 375px: verification state, confirmed tier/amount/cycle, built arrival summary, clear future status and next action; desktop: identity panel beside actual available actions.
- Loading: “Checking your membership”; empty: no owned intent with safe membership link; error: “Couldn't verify activation” plus Retry; restricted: correct account sign-in.
- Success: actual confirmed entitlement only; offline: unverified/pending, no celebration declaring active; provider status query text alone is not entitlement.
- Trust/copy: static unlocked strings must use availability keys, not claim Featured/missions/support live; preserve existing respectful arrival tone without charitable pledge.
- Accessibility: announce verified state once, restore focus after retry, no motion-required identity reveal; translate complete strings, not fragments.
### /membership/billing — src/routes/membership.billing.tsx:25–37,65–107
- Purpose/entry: inspect history and renewal; primary Manage auto-renew; secondary receipt/history and return to membership.
- 375px: tier, period/renewal status, plain cancellation terms, history cards and one control; desktop: compact history table beside plan summary.
- Loading: identity/detail/history skeletons; empty: authenticated no paid history with View plans; error: retry without “no receipts”; restricted: sign-in state and no billing queries.
- Success: period-end and renewal state from authoritative detail; offline: stale history, cancellation disabled; no promise that intents list is full lifecycle history.
- Trust/copy: “Auto-renew off — access remains until [date]” only after confirmed provider/local action; cancellation failure explicitly says state unchanged.
### /membership/playbook — src/routes/membership.playbook.tsx:32–65
- Purpose/entry: discover real actions after activation; primary Open next built action; secondary membership overview and profile.
- 375px: tier/status, actionable list, optional progress and actual next step; desktop: action list plus reference guide.
- Loading: skeleton; empty: Free guidance; error: retry; restricted: sign in; success: real permitted actions only; offline: local progress labeled non-authoritative.
- Trust/copy: tapping a playbook row is not proof a feature was used; “everything live” finale cannot include unbuilt ranking perks.
- Accessibility/i18n: no tick/celebration implying payment or entitlement; translate status and preserve reduced-motion behavior.
### /memberships — src/routes/memberships.tsx:3–12
- Purpose/entry: legacy alias; primary automatic redirect to /membership; preserve safe search/hash and replace history.
- 375px/desktop: no duplicate plan screen; transient navigation status and explicit Continue to membership link if redirect fails.
- Loading: redirect status; empty: not applicable, never blank zero-tier page; error: destination retry; restricted/success/offline defer to destination policy.
- Trust/i18n/a11y: no duplicate purchase action, canonical route retained, readable navigation announcement.
### /profile membership/boost surfaces — src/routes/_tabs.profile.tsx:115–116,205,527–528
- Purpose/entry: self profile; primary contextual View membership / View active boost within relevant card; secondary Store and Billing.
- 375px: identity, resolved tier, real active/pending boost and account links; desktop: identity with card sidebar.
- Components: MembershipProfileCard and useMembership; BoostBanner shared state is defined at src/components/store/BoostBanner.tsx:23–41,73–143.
- Loading: neutral identity; empty: resolved Free/no active boost; error: “Status unavailable” with Retry; restricted: sign-in; success: actual tier/source/expiry; offline: last-known read label.
- Trust/copy: bought boost not active until grant exists; no sharing private billing reference; locale/timezone display never changes expiry instant.
### /store, /product/$slug and /checkout/success cross-area boost entries
- Files: src/routes/_tabs.store.tsx:5–6,94–103; src/routes/_tabs.product.$slug.tsx:94; src/routes/checkout.success.tsx:15–35.
- Purpose/entry: compare/buy boost then see fulfilment; primary correct Buy / Sign in / View activation; secondary actual product details and profile.
- 375px: real product terms, account requirement, shared quote, confirmed payment and pending/active/delayed account state; desktop: product/summary columns.
- Six states follow PRD 07; read errors must stay error, free/digital never promises parcel shipping, offline cannot create paid entitlement.
- Trust/i18n/a11y: source=store or membership visibly distinguishable when explaining grant; not a new stacking policy or XP formula.
### /admin/memberships — src/routes/admin.memberships.tsx:25–51,75–100
- Purpose/entry: admin support; primary Inspect selected membership; secondary approved grant/revoke/reset or pending-intent approval.
- 375px: purpose/state/KPIs, filters, member cards and explicit action sheet; desktop: table/detail, exact counts governed by PRD 10.
- Loading: skeleton; empty: authorized no matching memberships; error: retry; restricted: admin-only denial; success: actual rows and provider state; offline: inspect stale data only.
- Trust/copy: reset test account is not purchase proof; reason/actor/affected ID required; distinguish manual entitlement from recurring subscription and provider cancellation.
### /admin/store/boosts — src/routes/admin.store.boosts.tsx:33; src/lib/store-boosts.functions.ts:46–84
- Purpose/entry: staff boost inspection; primary Open selected boost/order; secondary filters and PRD 08 product controls.
- 375px: purpose, source/status filters, grant cards; desktop: table with owned order links; no invented “grant boost” action from a read-only function.
- Loading/empty/error/restricted/success/offline follow shared contract; source/expiry shown, failed grant read never becomes zero boosts.
- Trust/i18n/a11y: explain source and actual active instant; preserve scoped permissions and no manual XP award from a display screen.

## 9. Design preferences
- Obsidian/gold/emerald tokens and tier themes remain; identity decoration must not imply resolved paid entitlement during loading.
- Use clear type hierarchy, 4/8px spacing and ≤200ms motion; reduced-motion removes tilt/celebration dependence.
- Gold highlights one selected primary action; future status is explicit text with AA contrast in both modes.
- No fake annual urgency, invented popularity, fabricated savings or pop-up upsell within billing/cancellation/payment flows.
- Sports imagery follows Constitution VII with knees covered; no altered sacred imagery or charity-themed promise.

## 10. Functional requirements
| ID | Requirement (MUST/SHOULD) | Priority | Source (ledger/finding) | Acceptance (Given/When/Then) | Release |
|---|---|---|---|---|---|
| MEM-FR-01 | MUST document last evidenced RM12/29/59 and RM120/290/590, reverify runtime before current-price claim | P0 | REQ-MEM-01; C1; OL L164 | Given source/DB/page mismatch, When QA compares all tiers/cycles, Then record exact discrepancy without inventing or automatically changing price policy | 021 truth/verification |
| MEM-FR-02 | MUST accept valid configured plan-backed OR ad hoc recurring rail | P0 | C2; billing.functions.ts:701–707 | Given NULL plan ID and valid configured recurring amount/cycle/currency path, When checkout is requested, Then plan absence alone does not block or fall back to one-off billing | 021 corrected acceptance |
| MEM-FR-03 | MUST fail closed only if no valid configured recurring rail exists or specific safety guard fails | P0 | Constitution X; C2; REQ-PAY-01/05/06 | Given missing/mismatched rail credentials or invalid tier/currency, When subscribe is attempted, Then honest unavailable/reconciliation state and no unsafe provider POST | 021 |
| MEM-FR-04 | MUST label every unbuilt perk “Coming soon” across all surfaces | P0 | 021 FR-031; C17; OL L203 | Given an UNBUILT_PERKS key, When pricing/overview/success/playbook/profile renders, Then it never claims active/unlocked behavior or drives a purchase claim alone | 021 |
| MEM-FR-05 | MUST remove charity/Barakah pledge from visible and metadata surfaces | P0 | 021 clarification:20; REQ-DEN-01 | Given any tier, When all membership content/metadata renders, Then no Barakah Fund or unsupported giving pledge appears, even as Coming soon | 021 |
| MEM-FR-06 | MUST distinguish unresolved/error from Free/current paid tier | P0 | use-membership.ts:103–116; PHD5-007 | Given failed membership read or signed-out billing user, When view settles, Then status unavailable/sign-in appears, not Free or empty paid history | 021 regression |
| MEM-FR-07 | MUST keep same-tier checkout non-destructive and idempotent | P0 | REQ-MEM-02; F-008 | Given active same-tier subscription, When clicked repeatedly, Then it stays active and returns management/already_subscribed without cancellation/new provider subscription | next runtime proof; preserve 021 regression |
| MEM-FR-08 | MUST preserve existing provider-first cancellation and period-end entitlement | P0 | REQ-MEM-04; lifecycle-runtime.functions.ts:11–18 | Given provider cancel fails, When user turns off auto-renew, Then no false cancelled success; confirmed cancellation retains access to period_end | next verification |
| MEM-FR-09 | MUST activate boosts only after authoritative payment/grant | P0 | REQ-MEM-05/07; OL L170 | Given paid order with delayed/failed grant read, When receipt/profile opens, Then activating/delayed/error is distinct from active/no boost and client never grants XP | 021 honesty regression; full provider proof next |
| MEM-FR-10 | MUST retain source-aware boost/discount policy and locked XP engine | P0 | REQ-MEM-03; C15; OL L054/L055/L126 | Given Store and membership boosts or league/Store pricing, When displayed/quoted, Then use authoritative source/rule without inventing stacking or merging discounts | next verification |
| MEM-FR-11 | MUST map B/C/E to actual QA identities and mark Pro D BLOCKED | P0 | 021 FR-033; PHD5-007; OL L164 | Given no Pro account, When Phase D runs, Then B uses QA_FREE, C QA_PLUS, D BLOCKED and E proves perk truth with authorized actual tiers only | 021 |
| MEM-FR-12 | MUST preserve scoped reasoned audited staff membership controls | P0 | REQ-MEM-06; REQ-ADM-04 | Given non-admin or wrong target/test-reset request, When admin control runs, Then deny without mutation; actual changed authorized control has one durable success audit, retries none | next; PRD 10 authority dependency |
| MEM-FR-13 | MUST retain five host keys as unbuilt until end-to-end shipped proof | P0 | C17; OL L195–L204 | Given ranking source/tests without applied migration/live proof, When tier promises render, Then Coming soon remains and removal is deferred to ranking release | 021 honesty; ranking next |
| MEM-FR-14 | SHOULD verify one h1, per-request locale and accessible billing controls | P1 | PHD5-002/003; ORL J1/J3 | Given seven locales/two themes/375px, When routes render, Then first strings/direction agree and all actions have visible labels and ≥44px targets | 021 h1/locale; broader polish next |

## 11. Non-functional requirements
- Security: validate authenticated user against owned billing intent/membership; service-role access follows server authorization, not caller-supplied user IDs [3].
- Money idempotency: per-user lease and stable provider reference recovery prevent duplicate recurring POST after uncertain network result; do not replace this seam with UI debounce.
- Policy: NULL plan IDs are configuration choice, not invalidity; a configured rail must still pass mode, credential, amount, cycle, currency and ownership checks.
- Privacy: redact customer email/provider tokens, no raw secret-bearing response logging; authoring does not read private credentials.
- Proposed performance: p75 membership page LCP ≤2.5s and read response ≤1.5s; baseline UNVERIFIED, no fabricated subscriber conversion target.
- Proposed boost visibility target: p95 ≤10s after confirmed entitlement commit; 5s polling interval is existing code, not evidence this target is met.
- State honesty: failed boost read currently caught to null in BoostBanner.tsx:100–113 is a reviewed risk; prove/fix error-vs-absence in contained 021 UI if reproduced.
- SSR/i18n: per-request locale, one h1 and consistent RTL; dates use explicit local display while period/expiry comparisons use UTC instants.
- Accessibility: WCAG 2.2 AA with manual billing/cancellation keyboard and screen-reader checks; cancellation confirmation does not trap focus.
- Audit: separate business mutation-success event from lifecycle best-effort history and read diagnostics; do not claim existing historyPersisted=false is durable success audit.

## 12. Data & technical design
- membership_tiers exposes optional plan IDs, active, currency and prices: src/integrations/supabase/types.ts:4807–4820.
- memberships stores cancel_at_period_end, payment_mode, period_start/end, provider/ref/recurring ID, status, tier and user_id: types.ts:4849–4866.
- membership_provider_subscriptions type block exists at types.ts:4760–4772; current DB uniqueness/catalog state remains separately unverified.
- startMembershipCheckout reads price/active server-side and obtains claimSlot before provider creation: membership-billing.functions.ts:445–484.
- plan_id branch is optional and ad hoc payload retains currency plus amount/cycle: billing.functions.ts:688–707.
- Mode-specific credentials, sandbox fallback and missing-config refusal are explicit: src/lib/hitpay-mode.ts:77–114,121–131.
- Manual DuitNow is an existing separate approval path per billing.functions.ts:23–24; no new assumption that it satisfies recurring billing.
- getMyActiveBoost selects actual source/order/expiry and orders by multiplier then expiry: src/lib/store-boosts.functions.ts:21–43; this is read selection, not a new stacking rule.
- Shared UI derives benefit built availability from isPerkUnbuilt in addition to tier eligibility; static success/playbook text must be keyed or otherwise reconciled without new unbuilt claims.
- Preserve authoritative immutable Store membership snapshot; current tier updates do not retroactively reprice old orders.
- Next history work must handle failed Promise.all reads rather than rows??[] in membership-lifecycle-runtime.functions.ts:58–68; do not widen 021 into an unproven full lifecycle rewrite.
- No schema edit is performed here; future changes are forward-only/idempotent, lock_timeout ≤8s, owner applied and separately probed.

## 13. Edge cases & alternative scenarios
1. Plan ID NULL but valid sandbox recurring credentials: ad hoc amount/cycle path remains available, not blanket blocked.
2. Non-NULL plan ID but invalid/mismatched provider configuration: fail closed; plan presence is not readiness proof.
3. No valid configured recurring rail: unavailable state explains why without manufacturing an alternative rail or provider intent.
4. Same-tier rapid repeated taps: already_subscribed remains non-destructive and creates no second subscription.
5. Lost provider response after creation: recover by stable reference/lease, never blind repeat POST.
6. User switches accounts mid-checkout: discard actor-bound intent/quote state and refuse access to another user's intent.
7. Cancel fails provider-side: do not flip renewal off locally or claim a success toast.
8. Cancel succeeds provider-side but local persistence fails: reconciliation state, preserve evidence and avoid a new subscription until resolved.
9. period_end exactly now: canonical lifecycle determines access; client timezone must not extend or truncate entitlement.
10. Yearly/monthly switch crosses Malaysia midnight: compare UTC/provider contract, show explicit local dates and preserved cycle amount.
11. Unbuilt host feature appears on success/playbook but not pricing: same availability contract prevents contradictory unlocked claims.
12. Static head says giving while cards omit Barakah: metadata/copy audit removes unsupported pledge, not just PerkKey.
13. Boost read network error: status unavailable/retry, not a confirmed no-active-boost result.
14. Duplicate paid webhook: one boost grant/effective entitlement effect; no duplicate audit success for retry.
15. Monthly included boost and purchased boost overlap: retain existing engine/rule and source; never invent additive multipliers.
16. Refund/revocation after paid boost: use current authoritative entitlement; no permanent optimistic active banner.
17. Deleted/suspended user requests billing: preserve privacy and lawful history through existing policy, no inferred public entitlement.
18. No actual Pro/Elite test identity: D/affected E assertions BLOCKED, not “passed as admin” or inferred from Plus.
19. Role change while admin reset dialog open: reauthorize current actor and require reason; test reset cannot masquerade as provider payment proof.
20. Prayer-time quiet notifications defer message: entitlement/expiry truth continues; worship data remains private and is not a membership analytics signal.

## 14. Dependencies
- PRD 07 shares immutable quote, paid Store boost flow, receipt and current-tier revalidation; no inline cross-area discounts.
- PRD 08 owns typed product capabilities and mutation audit; connector read/preview cannot create subscription or boost entitlement.
- PRD 10 owns admin authority, membership-list exact counts and sensitive staff actions; scoped roles do not inherit admin generally.
- Shared locale/h1 lane owns PHD5-002/003; source green does not establish first-paint live correctness.
- Owner recurring configuration/provider dashboard, account fixtures and owner-only Publish/migration approval remain MEM gates.
- tier-ranker migration and live ordering belong to future ranking release before any UNBUILT key removal.

## 15. Metrics
| Metric | Source / instrumentation status | Proposed target and measurement |
|---|---|---|
| North Star: truthful usable paid entitlement | memberships at types.ts:4849–4866; current active baseline UNVERIFIED | 100% approved journeys show real tier/built availability matching authoritative records |
| Price agreement | membership-perks.ts:32–37 and tier catalog types.ts:4807–4820 | 0 mismatches across four tiers/two cycles in post-Publish QA; current runtime must be probed |
| Recurring readiness decision | billing.functions.ts:445–484,688–707; dedicated readiness event not established | 100% matrix distinguishes valid ad hoc from invalid rail, 0 plan-null-only false blocks |
| Unbuilt claim leakage | UNBUILT_PERKS at membership-perks.ts:176–206 | 0 future-only features advertised as active across all enumerated surfaces/metadata |
| Boost reflection latency | BoostBanner.tsx:23–41,121–143 | Proposed p95 ≤10s after grant commit; measure commit→view separately from payment delay |
| Duplicate provider/grant effects | provider subscription types.ts:4760; stable lease source at billing:472–489 | 0 extra recurring subscriptions/grants per replayed logical request |
| Checkout funnel | targeted grep for membership-specific start/success tracking in membership route/events modules found no named funnel | UNVERIFIED instrumentation; establish baseline before churn/conversion target, do not claim global absence |
| Cancellation honesty | billing route:94–105; runtime provider-first contract:11–18 | 0 false auto-renew-off success when provider result is uncertain/failed |
- Targeted negative-control naming variants used: membership.*(start|checkout|success) and subscribe.*(event|track) in event modules; route track/analytics search found no dedicated funnel emitter.
- Existing billing intent history is not a measured churn dataset until completeness/definitions/exclusions are verified.

## 16. Risks
| Risk | Likelihood × impact | Mitigation |
|---|---|---|
| Stale brief prices reintroduced | High × High | C1 evidence reference and fresh DB/page/source comparison, no automatic repricing |
| NULL plan-only fail-closed regression | High × High | C2 corrected matrix for valid ad hoc recurring path |
| Unbuilt success/playbook benefits bypass labels | High × High | Keyed availability contract and all-surface negative tests |
| Uncertain provider creation duplicated | Medium × High | Preserve lease/reference recovery and sandbox fault injection |
| Missing QA identity disguised as pass | High × High | Actual actor/tier evidence; Pro D BLOCKED |
| Boost error flattened to absence | Medium × High | Error-state contract and negative read failure tests |
| New ranking claims precede schema/runtime | Medium × High | Keep UNBUILT keys until owner migration and full entry-point proof |

## 17. Open questions / owner decisions
- MEM-G1: confirm source/DB/page price agreement on published candidate; RM12/29/59 is last evidence, not an invitation to restore stale RM19.90/49.90/99.90.
- MEM-G2: verify actual configured recurring rail in sandbox; NULL plan IDs need no mandatory owner fill. Changing current recurring policy requires a separate explicit decision.
- MEM-G3: supply a genuine Pro account or run Scenario D personally; supply actual Elite identity for tier-specific E proof or mark those assertions BLOCKED.
- MEM-G4: resolve Plus Store discount only if necessary; preserve C15 separation between Store and competition discounts.
- MEM-G5: approve bounded sandbox purchase/cancel/refund/renewal fixture actions, provider observation and cleanup; no live money.
- MEM-G6: choose future ranking scope/apply migration before removing five UNBUILT host keys; C17 remains future readiness question.
- MEM-G7: owner applies any approved schema changes and Publishes exact candidate; LIVE keys stay NO-GO independently of plan-ID choice.
- C1/C2 corrections are explicit priors, not genuinely open questions asking owner to repeat settled instructions; current configuration remains unverified.
- C14/PHD5-003 requires real request-path proof; C5 receipts require independent delivery proof; charity absence is settled policy, not a parking-lot idea.

## 18. Ledger traceability
| Ledger row(s) / finding | FR or explicit disposition |
|---|---|
| REQ-MEM-01 | MEM-FR-01/04/06; stale prices corrected with C1, actual tier proof required |
| REQ-MEM-02 | MEM-FR-07; re-subscribe/same-tier safety, next real lifecycle proof |
| REQ-MEM-03 | MEM-FR-10; server quote discount, no invented Plus policy |
| REQ-MEM-04 | MEM-FR-08; period-end retention and provider-first cancellation |
| REQ-MEM-05 | MEM-FR-09; confirmed payment/grant only |
| REQ-MEM-06 | MEM-FR-12; reasoned authorized reset, never provider evidence |
| REQ-MEM-07 | MEM-FR-09; immediate invalidation plus honest active/pending/error state |
| REQ-PAY-01/02/03/04/05/06 | MEM-FR-02/03/07/08; mode/credential/MYR/replay/delivery safety; LIVE owner non-goal |
| REQ-STR-03/07/13/14 | MEM-FR-09/10; PRD 07 owns Store payment/guest/refund, no account unlock for unauthenticated guest by implication |
| REQ-TLG-03 | MEM-FR-10; separate competition fee rule retained, C15 |
| REQ-DEN-01; REQ-NOT-01/02/03 | MEM-FR-05/08/09; worship free/private, delivery independent |
| REQ-ADM-04 | MEM-FR-12; PRD 10 C6 authority proof |
| REQ-UUX-01/02/03/04; ORL J1/J3 | MEM-FR-14 and screen contract; full polish next |
| REQ-PRC-01/02/03/04; ORL F1/F2/F3 | All gates; no Lovable agent, empirical proof, sandbox only, owner live keys |
| OL L164 | MEM-FR-01/04/06/11; four identities and actual billing lifecycle, no fabricated completion |
| OL L170 | MEM-FR-09/11; purchase→entitlement proof |
| OL L195 | MEM-FR-13; tierPriorityBoost implementation belongs next ranking release |
| OL L196 | MEM-FR-13; actual gate/tier/fairness/spotlight tests next |
| OL L197 | PIP serial tests/typecheck for ranking next; local suite ≠ live proof |
| OL L198 | MEM-G6; host_tier/owner_tier trigger/backfill migration owner-gated |
| OL L199 | MEM-FR-13; discovery rails ranking next, no source-only Coming soon removal |
| OL L200 | MEM-FR-13; Sessions ranking next |
| OL L201 | MEM-FR-13; actual Pro/Elite host ordering proof next and identity-gated |
| OL L202 | MEM-FR-13; truthful Featured chip only after implemented source/rule, not verification badge |
| OL L203 | MEM-FR-04/13; explicitly defer removal until shipped end-to-end; resolves C17 without suppressing the row |
| OL L204 | PIP future ranking verification/release owner; no commit/push in this analyst task |
| OL L054/L055/L126 | MEM-FR-10; locked XP meaning/rules; owner Honours resolution outside this slice, do not choose implicitly |
| OL L128 | MEM-FR-06/14; tier identity presentation coverage next, current source not four-tier live proof |
| OL L165 | MEM-G5; real sandbox Store+membership proof with nonsecret evidence, no manual paid |
| OL L080/L085/L173 | MEM-G5; receipt/refund/device proof independent and owner/external-gated |
| OL L030/L124/L125/L133 | MEM-FR-14; seven-locale accessible labels/RTL; broad light-mode scope remains next |
| 021 FR-031/033 | MEM-FR-04/05/11 |
| 021 FR-032 and spec.md:137,214,257 | MEM-FR-02/03 explicitly correct NULL-only block using verified optional-plan code; no silent policy change |
| PHD5-002/003/007; F-008; D11 MB1 | MEM-FR-01/06/07/11/14; historical evidence differentiated from current runtime |
| C1/C2/C5/C14/C15/C17 | MEM-FR-01–05/08/10/13; preserve contradictory provenance, correct stale priors |
| R5/R6/R7/R10/R13 | Genuine billing, contrast, device receipts, real QA identities and approved account cleanup remain tracked |

## 19. Sources
- [1] Baymard official checkout research, fetched 2026-10-17: https://baymard.com/lists/cart-abandonment-rate . Qualitative friction only; no ILWIR conversion or subscriber baseline imported.
- [2] Shopify official developer guidance, verified WebFetch passages on 2026-10-17: https://shopify.dev/docs/apps/build/orders-fulfillment/order-management-apps/build-fulfillment-solutions . State-dependent actions; not a HitPay recurring contract.
- [3] Supabase official RLS documentation, verified WebFetch passages on 2026-10-17: https://supabase.com/docs/guides/database/postgres/row-level-security . Grants/row authorization/service-role boundaries.
- [4] MCP official versioned tools specification, fetched 2026-10-17: https://modelcontextprotocol.io/specification/2025-06-18/server/tools . Older version explicitly labeled; sensitive-operation confirmation/access controls.
- [5] Stripe official subscription lifecycle, fetched/re-fetched for exact passages 2026-10-17: https://docs.stripe.com/billing/subscriptions/overview . Initial payment/subscription/entitlement and end-of-cycle cancellation documented; Stripe-specific timing and delayed-payment rules are not copied into HitPay policy.
- [6] WooCommerce official order statuses, fetched 2026-10-17: https://woocommerce.com/document/managing-orders/order-statuses/ . Distinguishes paid processing/fulfilled and manual-refunded labels; no ILWIR provider proof implied.
- [7] Medusa official Admin product guide, fetched 2026-10-17: https://docs.medusajs.com/user-guide/products . Product/variant/collection organization and list controls only; not a membership entitlement contract.
- research/R1-user-evidence.md:437–481,662–693 is historical evidence/contradiction source, not fresh DB/page proof.
- src/lib/membership-perks.ts:27–37,112–157,168–209 supplies current source price/perk definitions; stale comments at lines 4–8 are not current entitlement facts.
- src/lib/membership-billing.functions.ts:9–24,445–489,532–539,678–739 proves optional plan branch and lease-shaped creation; no HitPay official API success is inferred.
- supabase/migrations/20260614203132_2cc0e298-6440-48a4-9827-031b51d2f2b3.sql:88–100 corroborates seed, not applied runtime schema.
- research/R3-commerce-admin-mcp.md not found in research inventory; no R3 conclusions fabricated.
- Retrieval record: cited Shopify/MCP/Supabase RLS/Baymard pages returned usable content; Shopify/Supabase RLS were re-fetched for exact passages after ambiguous summary provenance. Signed-upload API section failed retrieval in PRD 08 and is not used to establish membership behavior.
- No private credentials, live account details, current membership counts, provider calls or application mutations were accessed during authorship.
