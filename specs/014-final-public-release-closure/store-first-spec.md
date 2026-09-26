# Store-first amendment to Spec014

Date: 2026-09-26. Phase A: planning only. Controlling owner source: Store-first
two-model delivery contract and the owner's three clarification answers in this
conversation. This is not Spec015 and does not replace accepted source work.

## Scope and completion

First milestone: configured Obsidian -> guest/member checkout -> genuine HitPay
SANDBOX settlement -> durable customer/admin order -> internal email and physical
device FCM -> manufacturing/packing/tracking -> refund/reconciliation; plus the
complete authenticated customer-support request/reply chain. Sessions follows.
Preserve Specs001-014, seven-tab navigation, public catalogue security, privacy,
occupancy, auth and chat repairs. Optional telemetry and T-014-331 are deferred
unless a reproduced Store/security/compatible-release dependency requires them.

Planning completion is not source completion or production acceptance. Existing
S01-S22 remain intact; S23-S32 extend them. No case is passed by this amendment.
No live keys, actual customer mutations, paid service changes, production SQL,
main integration or Publish are authorized by completing planning.

## Resolved owner decisions

- All three Obsidian packages offer Standard, Number only, Name + number.
- Personalisation is included in current package prices; surcharge is zero.
  Existing discounts/shipping remain server-owned and unchanged.
- Printed name allows ASCII A-Z, spaces, hyphens and straight apostrophes;
  lowercase ASCII input is visibly converted to uppercase. Maximum 12 characters
  including spaces/punctuation. No accents, transliteration or other scripts.
- Number is one or two ASCII digits, range 0-99, kept as text. `0`, `00`, `7`,
  `07`, `99` are valid; `07` and `7` are distinct intended prints. No implicit
  trimming/coercion of numbers, signs, decimals, exponents or non-English digits.
- Once printing starts, the personalized item never increases normal sellable
  stock again. Only unprinted, unused, inspected blanks may be restocked. Refund
  and defect/wrong-print support remain possible without restocking.
- Show a premium live preview where practical, restrained gold/emerald feedback,
  counter/validation and a YOUR KIT summary before purchase. No fake urgency,
  excessive animation, hidden price or displaced/clipped controls.

## Requirements

| ID | Normative requirement and observable acceptance |
| --- | --- |
| SF01 | Merchant-only typed, versioned product-input authoring with enablement, stable IDs, translated label/help, ordering, text/digit-text/choice types, bounded constraints and non-executable conditional required rules. Shared preview/live renderer. Draft cannot change published product or historical order. Ordinary customers cannot edit configuration. |
| SF02 | Standard submits no printed name/number; Number only requires number and forbids name; Name + number requires both. Name canonicalization is ASCII-uppercase and outer-space trim, displayed immediately and confirmed in YOUR KIT; preserve internal spaces/punctuation, require at least one letter, reject controls/markup/unsupported characters rather than stripping them. Count the final ASCII string, reject over 12, never truncate. Reject unknown/disabled fields, wrong product/schema and unexpected values. Switching modes clears irrelevant submitted values; a separate unsent draft may be restored when switching back. |
| SF03 | Canonical customer line identity includes variant, config version, exact canonical printing and existing commercial attributes. L/YUSUF/07 and L/ALI/10 stay separate. Identical configurations can merge quantities atomically; quantity >1 clearly means identical printing. Inventory combines all stock-consuming lines by SKU with existing locking/order rules. |
| SF04 | Exact customization travels through both purchase CTAs, guest/member/cart/preview paths, quote, payment resume, order, receipt, admin and manufacturing. Quick-add routes to required configuration. Retain recoverable actor-scoped drafts through errors, refresh/login recovery; no name, token or private input in share URLs, telemetry or logs. Shipping/account identity is separate. |
| SF05 | Server validates current product configuration and owns price/discount/shipping/availability. Quote hash and DB finalization bind exact line identity, customization snapshot, quantities and totals. Legacy frozen v1 quotes/orders remain valid under their original rules; do not recalculate paid orders from current catalogue. Stale configuration requires explicit review/requote. |
| SF06 | Real product media remains primary. Live text preview uses a verified suitable jersey asset if available; otherwise an explicitly illustrative print-area preview alongside the real media, never a fabricated photograph. Preview text exactly matches canonical printing. Semantic labels, counter, errors and reduced-motion behavior; stable dimensions and no layout jump. YOUR KIT shows package, size, mode, name, number, quantity and server price; unresolved/error quote never appears final. |
| SF07 | Store list/PDP/cart/guest and member checkout/receipt/orders/admin/support all have reachable controls and coherent empty/loading/restricted/failed/success states. Measure rectangles, hit targets, full focus visibility and scroll-end reachability, not merely DOM presence. Widths 320/360/375/390/414/768/desktop, short height, portrait/landscape, 200% text, RTL, keyboard, validation and modal states. No double safe-area/bottom reservation or unrelated global padding fix. Preserve seven-tab shell behavior. |
| SF08 | Guest, Free, Plus, Pro, Elite and applicable monthly/yearly, first/repeat/expired/unavailable entitlement branches use canonical existing pricing. Actual sandbox gateway checkout, not preview-cart simulation, proves amount/currency/reference/mode/signature, duplicate/out-of-order/delayed/failed/abandoned events and safe resume. Return URL is never paid authority. Plain physical/preorder/digital behavior is preserved. |
| SF09 | Exact order is visible at authorized direct admin detail and slip URLs after refresh with immutable printed details, package/size/quantity, totals/mode/payment/fulfilment/refund state. Existing exports preserve leading zeros as text and escape formula injection. Unauthorized, read-only and wrong-customer roles cannot mutate or read privileged data. No merchant statistics may count sandbox as real sales. |
| SF10 | Persist irreversible printing-start proof separate from payment/fulfilment status. Server/DB enforces the no-restock-after-start rule under concurrency, replay, refunds, local settlement and reconciliation. Inspection records actor/time/unused/unprinted evidence. Refund success can remain valid when restock is denied. Legacy unknown printing state fails closed for new personalized snapshots. No automatic historical manufacturing assertion. |
| SF11 | Paid order fanout is distinct from pending checkout. Correct eligible recipients, secure exact deep links, deduplication, unread, preferences, bounded retry and independent email/FCM channels. Preserve paid order when notifications fail; make delivery failure actionable. Internal notes never notify customers. |
| SF12 | PDP/order context -> authenticated support message -> correct staff thread/unread -> internal email + physical device FCM -> exact deep link -> staff reply -> correct customer. Cover absent/invalid token, denied permission, foreground/background/closed supported app, timeout, exhausted retry, quiet hours and two simultaneous recipients/messages. QUEUED, PROVIDER_ACCEPTED, INBOX_RECEIVED and DEVICE_RECEIVED are separate proof fields. |
| SF13 | Inventory all pending migrations from real history, not a quoted cohort count. Validate target roles/policies/functions/triggers, old clients, legacy rows, transaction runner, backup and recovery. Keep schema/config activation/code compatible. Exact coordinated approval precedes main/SQL/Publish; verify loaded build and sandbox identity before acceptance. |

## Current product baseline, not permission to rewrite catalogue

Read-only connector inspection: live product `fcab8016-5601-4470-92fe-851983087dfb`,
slug `ilwir-obsidian-energy`, physical/preorder, published/active/public.
Thirty variants: XS,S,M,L,XL,2XL,3XL,4XL,5XL,6XL across Signal/Match/Complete.
Observed base package prices MYR79/119/149; stock/reserved zero is consistent
with preorder and must not be silently changed. Existing metadata has no input
schema. The other Obsidian product is archived/inactive; do not activate it.
Re-read current config before an approved catalog activation; these are dated facts.

Read-only published PDP baseline (loaded build not identified): at 375x812,
document width369, visible Buy now rectangle x17/y739/w335/h44, bottom783.
No horizontal overflow or clipped CTA reproduced in that one state. It does NOT
disprove the owner's cropped symptom at other states/heights/keyboards. No
purchase was made. Baseline showed Pro price75.05 and campaign/popularity copy;
verify candidate truth guards and configured expiry before any copy change.

## Exclusions and stop conditions

No Shopify migration, arbitrary code/HTML fields, uploads, new paid add-ons,
photorealistic 3D builder, bulk/team-order editor, dynamic pricing, unsupported
returns, new promotion, stack upgrade, broad admin redesign or broad audit.
Stop a dependent action on unverifiable actor/config/schema/payment authority;
record the exact blocker without calling the entire application broken.
