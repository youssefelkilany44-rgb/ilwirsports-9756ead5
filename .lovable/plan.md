# ILWIR — Customer-Truth Delivery Pass

One authoritative price, one unread number, real push delivery, and complete Flex/Team journeys. Built in ordered waves so nothing already working gets rebuilt.

## Guardrails

Nothing in the following list is touched except to extend it: HitPay sandbox request creation, the server-authoritative commerce quote, refund compare-and-set and audit, the realtime hub, club chat access rules, kicked/rejoin protection, waitlist concurrency, membership idempotency, and existing tests.

---

## Wave A — Price truth (Store)

One pricing kernel, computed on the server, reused by every surface.

- Extend the existing quote engine (`src/lib/store-pricing.ts` + `commerce-quote.server.ts`) into a single resolver that takes user identity, membership tier and active/expired state, selected package, quantity, and any promo code, and returns: public unit price, effective unit price, saving, line total, and the reason for each adjustment.
- Product page, package cards, sticky Buy Now, cart, checkout, order, payment amount, receipt, admin order view, and refund all read that one result. The browser never supplies a price; checkout recomputes.
- A PRO member sees `MYR 75.05 · PRO member price · Was MYR 79 · Save MYR 3.95`, with the effective price dominant, on the buttons too. A guest sees `MYR 79.00` and, at most, a note that members save — never a price they cannot pay.
- Stacking becomes explicit configuration: membership benefit, quantity/squad discount, and promo code each get a declared stack rule, applied in a fixed order, enforced server-side.
- Everything the app already knows (signed in, tier, expiry, eligibility, existing registration, limits) is derived automatically. No promo code for a built-in membership benefit.
- Tests: guest, free member, active paid member, expired member, each package, quantity thresholds, promo + membership combinations, and price agreement across page/cart/checkout/order.

## Wave B — Purchase surface quality

- Development tools on the product page move behind an explicit dev/test flag; production has zero overlays, debug chips or test buttons.
- Mobile layering contract at 320/360/375/390/430: no content or CTA under the bottom bar, floating Playbook/Ask controls suppressed or moved on product, cart, checkout and payment, safe-area respected, no sideways scroll, one documented stacking order.
- Size & fit guide: proper sheet semantics, focus trapped, background inert, Escape/back closes, comfortable close target, internal scrolling, never hidden by the bottom bar, no tap-through to Buy, focus restored on close.

## Wave C — One unread number

- Pick and document one meaning: unread conversations (a thread with anything unread counts once). Chosen because the tab badge, the thread pill and the app badge then agree naturally.
- One derivation, built on the existing `chat-unread` / `session-chat-lifecycle` rules, feeds the thread pill, the /chats total, the bottom tab badge and the app badge. Removed, blocked, and expired-access threads are excluded.
- Notification bell uses the same principle: server truth on load, exactly one increment per realtime arrival, instant update on read/mark-all, no local-only count, no stale cached badge.
- Tests: 0, 1, 2, 9, 99, 100+, removed-from-thread, expired session chat, mark-read, live arrival, several mounted components, reconnect. One realtime channel, no duplicates.

## Wave D — Real push delivery

- Verify and complete the service worker background handler in `public/firebase-messaging-sw.js`, including click-through deep links. Action buttons and require-interaction stay optional extras; the base notification is useful without them.
- Delivery matrix proven per state: foreground in-app + stored in the bell, backgrounded OS push, closed-app push via the service worker, lock screen where the OS permits, offline retention within TTL, and delivery on reconnect only while still useful. A powered-off device is not claimed.
- Match reminders: high urgency, TTL matched to usefulness (3h/90m/45m/kickoff), collapse tags so an obsolete reminder cannot appear after kickoff. Every push is also written to notification history regardless of delivery.
- Observability per attempt: notification id, type, target user, token record, provider accept/reject, provider message id, sent time, invalid-token state, worker ack, open/click time. No credentials logged. Invalid tokens retired automatically.
- Permission UX: never on first paint. A contextual "Get match reminders" prompt that explains value first, an iOS Home-Screen install explanation when unsupported, and Settings → Notifications with per-category switches (match reminders, session changes, club messages, league updates, orders/payments, membership/billing, marketing), with essential operational alerts handled by product rule.

## Wave E — Flex League

- Guests can fully understand the product: format, rules, entry price with member saving shown as a benefit, location, season, current entries, and the whole journey. Login is required only at Join.
- Signed-in users get automatic tier, eligibility, registration state and member price, recomputed server-side at checkout; an expired membership gets no discount.
- The journey is continuous: join → pay if required → registration → opponent pool → propose match → agree time/date/venue → play → report result → opponent confirms → standings → next action → playoffs. Every state shows an explicit next action.

## Wave F — Team League

- Guest view: league, format, public fixtures, team and roster requirements, price, member/team benefits, rules.
- Player path: join a team by search or invitation → eligibility → request/accept → roster → registration state → fixture → result → table.
- Captain path: register team → details → crest → roster constraints → invite players → eligibility → entry fee → payment → approval → fixtures → roster management → results → standings.
- Limits and eligibility (capacity, roster min/max, duplicate registration, membership quota, sport/category, gender where configured, deadline, captain role, season status) are enforced on the server as well as in the UI.

## Wave G — Verification

- Real browser passes at mobile widths on Store, Flex and Team: click the controls, record route, action, network result, server result, resulting database state, console output.
- Focused regression runs plus full typecheck. Nothing is called done on a typecheck alone.
- The HitPay public webhook proof (signature → order → amount → ledger → pending-to-paid → receipt → reload → duplicate no-op) needs a publicly reachable endpoint; localhost cannot receive it. This is expected to be the one owner action.

---

## Technical notes

- Pricing kernel lives server-side alongside the existing quote; client components consume a resolved DTO only.
- Membership resolution reuses `get_active_membership_tier` and existing membership modules; no parallel entitlement system.
- Unread derivation reuses `src/lib/chat-unread.ts`, `use-chats-unread-total.ts`, and `session-chat-lifecycle.ts`; the fix is consolidation, not a new pipeline.
- Push work builds on existing FCM token tables and campaign/delivery tables; new columns are additive forward migrations only.
- Any database change is proposed as a migration for approval; no unapproved production SQL, no publish without the owner.

## Reporting

Every numbered requirement returns DONE with evidence, or BLOCKED with the exact technical blocker, in the requested report shape, ending with at most three genuine owner actions.
