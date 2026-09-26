# Store release execution checklist

Candidate: PR #15, `repair/runtime-0924`. This is the finite post-Publish Store
acceptance set, not a claim that any case passed. Run against the published URL
only after managed-service recovery, reviewed migrations/main integration,
coordinated approval, Publish and exact `/version.json` build identity. HitPay
stays SANDBOX. Use only owned QA accounts, products, orders and devices; never
mutate a real customer order. Stop dependent cases at the first failed smoke.

Status for all 22 cases: **NOT_RUN / BLOCKED**. Historical preorder/QR sandbox
orders do not pass a case here. For each run, save timestamp, deployed SHA,
actor/fixture alias (no secrets), route, action, screenshot/DOM assertions,
server order/event IDs, authoritative readback, negative control and cleanup
result. A 200 response or an enqueued event alone is not a pass.

Common UI assertions on every applicable customer/admin route: 375px and 390px
plus desktop; real visible links, price/currency and selection labels; no
horizontal overflow, clipped CTA, dead control, raw `{}` toast, indefinite
loading or false empty state. Capture loading, empty, failed, restricted and
success where relevant. Check keyboard focus and recoverable errors. Record
not-applicable controls explicitly rather than silently omitting them.

## Identity and catalogue

| ID / requirement | Actor; route; input/action | Expected UI and durable output | Fixture / evidence / cleanup |
| --- | --- | --- | --- |
| S01 Login/session | QA member and staff; `/login`, `/admin/login`; normal form login, refresh, sign out, wrong password. | Valid user reaches intended destination after refresh; invalid credentials get a useful error without losing input; no fabricated profile/zero state. Auth session exists only for valid login. | Owned two-role accounts; browser URL/DOM and server auth readback, wrong-password control; sign out both sessions. |
| S02 Staff boundary | QA member then staff; direct `/admin/orders`, `/admin/orders/<owned-id>`, `/admin/support`. | Member sees restriction and no order/support data; staff reaches list, exact detail and support inbox by hard navigation and client link. No permission/grant mutation. | Owned order/thread; screenshots and role-scoped server response; sign out. |
| S03 Store discovery | Guest; `/store`; open catalogue, search/filter, click visible product and back. | Links lead to the displayed product; title, image, price/currency and availability agree with server catalogue; draft/private product absent. No DB write. | One live owned physical product and one unpublished control; URL/DOM/read-only catalogue readback; remove QA publication only after confirming no linked orders. |
| S04 Physical PDP | Guest; `/product/<owned-slug>`; switch size/color variants, quantity and gallery media. | Selected image/label/price and quoted variant match; broken media has recovery, no silent fallback to first size; preorder is clearly marked when applicable. No order yet. | Owned two-variant preorder product with real approved media; screenshot, selected variant ID and server quote; restore authored QA draft if changed. |
| S05 Finite stock | Two owned shopper sessions; `/product/<finite-slug>` -> `/checkout` or `/checkout/guest?variant=<id>&qty=1`; race for last unit. | Exactly one reservation/order can hold last unit, second is shown out-of-stock/requote; `available = stock - reserved` never negative. | Dedicated 1-unit finite physical variant; concurrent request/order and inventory readback; cancel/expire owned pending order through approved UI and confirm release. |
| S06 Digital kind | QA member; `/product/<power-up-slug>` and `/cart`; choose supported `power_up` item. | Price/description, no physical shipping promise, correct digital benefit/eligibility; product kind and quote agree. No entitlement before paid event. | Owned published digital fixture; DOM/quote and entitlement-before snapshot; unpublish QA fixture after reconciliation. |

## Checkout and payment

| ID / requirement | Actor; route; input/action | Expected UI and durable output | Fixture / evidence / cleanup |
| --- | --- | --- | --- |
| S07 Quote/promo | Guest and member; `/cart`, `/checkout`, `/checkout/guest?variant=<id>&qty=1`; valid promo, expired promo, minimum-subtotal miss, shipping choice. | Line/subtotal/discount/shipping/total in MYR change only for valid conditions and agree to the cent with server quote; invalid code explains why. No price authority from browser text. | Owned coupon/physical variant; quote IDs and server readback, rejected-code controls; deactivate QA codes after linked orders are settled. |
| S08 Guest form | Guest; `/checkout/guest?variant=<id>&qty=1`; invalid then valid contact/shipping fields, Continue once/double-click. | Validation is field-specific; one pending owned order and one frozen quote, not two orders; payment modal opens once. | QA address/email and sandbox product; order/attempt IDs and duplicate-click control; settle or cancel owned pending order. |
| S09 Guest sandbox paid | Guest; S08 -> HitPay SANDBOX -> `/checkout/success?order_id=<id>&token=<owned-token>`. | Pending until signed webhook confirms; then explicit test-order badge, paid amount, receipt and order reference. One payment/one paid transition and one stock consumption. | Fresh owned sandbox card/payment request; provider dashboard/webhook ID, payment/order/stock readbacks and browser capture; later refund through S18. Never record token value. |
| S10 Payment resume/integrity | Guest; close sandbox modal, refresh guest checkout and retry saved order; change displayed/browser amount or stale variant before resume. | Same order/quote is resumed or a clear requote required; no second charge/order, no fabricated paid state, amount/environment/variant mismatch refused. | Separate owned pending order; attempt IDs, quote snapshot, provider negative control and UI; cancel pending order after readback. |
| S11 Member purchase | QA member; `/cart` -> `/checkout` -> sandbox payment -> `/checkout/success`. | Cart line, member tier discount and final server amount agree; one owned paid order linked to member and receipt, no guest-token dependence. | Owned member, physical variant and sandbox payment; provider event, order/quote readback and browser proof; S18 refund. |
| S12 Digital fulfilment | QA member; purchase S06 through `/checkout`, then refresh profile/benefit surface. | Digital entitlement absent before paid, granted exactly once after confirmed payment, displayed accurately on refresh; no shipping/tracking UI for digital-only order. | Owned `power_up` sandbox order; entitlement row/event proof and duplicate-webhook control; revoke via owned refund path and verify access removed. |
| S13 Guest/member history | Guest via S09 token and QA member via `/orders`; open success/history, refresh/deep link. | Each actor sees only their own order/receipt, real payment status and reference; another guest token/member gets no access. | Two owned orders plus wrong-token/member controls; screenshot and authorized/unauthorized server reads; purge no history, retain audit evidence redacted. |

## Admin operations and recovery

| ID / requirement | Actor; route; input/action | Expected UI and durable output | Fixture / evidence / cleanup |
| --- | --- | --- | --- |
| S14 Order navigation | Staff; `/admin/orders` search exact S09/S11 order, click View, hard-open `/admin/orders/<id>` and `/admin/orders/<id>/slip`. | Correct detail/packing slip, payment mode, items, totals, refund state and timeline; no empty shell or wrong order. Read-only. | Owned order; list/detail/slip DOM + server ID readback; none. |
| S15 Sale fanout | Staff and enrolled QA device; after fresh S09 payment open admin notification/deep link and internal email. | One truthful unread sale, correct order link, internal email received and device FCM received/openable; duplicate webhook creates no duplicate fanout. | QA staff inbox/device; notification/outbox/provider receipt plus real inbox/device/deep-link capture; clear owned unread state after recording. |
| S16 Fulfilment | Staff; `/admin/orders/<id>`; mark owned physical order packed, shipped with carrier/tracking, delivered; customer `/orders`. | Only allowed transitions; tracking link resolves to the intended carrier and customer sees the new status. Durable order/timeline/tracking and customer notification agree. | Fresh owned paid physical order, test tracking number with safe non-public link if needed; before/after rows, browser/inbox/device proof; do not mark an order delivered before actual QA transition is approved. |
| S17 Pending cancel | Staff; `/admin/orders/<pending-id>` Cancel, then retry Cancel. | Pending order cancels once, reservation released once and customer state truthful; paid order cannot be silently canceled instead of refunded. | Dedicated owned pending finite order and paid negative control; order/inventory deltas + UI; leave canceled QA record for audit. |
| S18 Refund/restock | Staff; `/admin/orders/<paid-id>` full sandbox refund with restock choice; replay same action/webhook. | Provider-confirmed refund, order/payment/ledger agree; restock only if selected and physically appropriate, exactly once; receipt/customer/support status updates, no false `refunded` on missing provider ref. | Owned paid finite order; provider refund ID, pre/post stock and ledger snapshots, duplicate control; retain redacted QA order and reconcile provider ledger. |
| S19 Refund failure | Staff; owned sandbox attempt with provider timeout/negative response, then reconciliation retry. | UI says pending/unverified, not refunded; no second provider refund or premature stock/access reversal; retry converges from provider truth. | Controlled owned provider failure fixture only if sandbox supports it; provider/event/ledger evidence; resolve outstanding attempt before leaving test. If sandbox cannot safely induce failure, mark BLOCKED, never simulate success. |

## Support

| ID / requirement | Actor; route; input/action | Expected UI and durable output | Fixture / evidence / cleanup |
| --- | --- | --- | --- |
| S20 Guest context | Guest; PDP/support CTA -> sign-in -> `/settings/support/contact`. | Product/order context survives auth and support chat opens; no dead `/support` or public `/contact` detour. Durable thread starts only after valid auth. | Owned PDP/order and QA member identity; URL, thread/context readback and wrong-auth control; close owned test thread through normal workflow. |
| S21 Customer message | QA Free, Plus, Pro and Elite accounts; `/settings/support/contact`; send one distinct owned order question per tier. | Message appears in matching staff `/admin/support` thread, unread count increments, admin internal email and real-device FCM arrive with correct deep link; no cross-tier/customer leak. | Four owned tier accounts, staff inbox/device; message/thread/outbox plus email/device receipt and access-denial control; resolve/archive owned threads. |
| S22 Staff reply | Staff; `/admin/support/<owned-thread-id>` reply, refresh customer chat. | One durable reply visible to correct customer, customer email/FCM/deep link received when preferences allow; retry does not duplicate; failed status read never invents payment/refund state. | Owned S21 thread and customer device/inbox; message IDs, delivery provider/inbox/device proof, wrong-customer control; close owned thread. |

## Gate and accounting

Execution order: S01-S04 and S14 read-only smoke first; then S05-S13; then
S15-S22. S16-S19 require fresh owned paid/pending fixtures; do not run against
the historical MYR81.10 preorder order. Record each case PASS/FAIL/BLOCKED/NA
with evidence links and cleanup. `PASS` requires both UI and authoritative
durable effect where specified; an unprovable provider/device step stays
BLOCKED. Current completed count: **0/22**. This denominator covers this
finite Store release set only, not whole-app or historical Spec014 tasks.
