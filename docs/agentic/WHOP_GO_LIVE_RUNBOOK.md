# Whop membership: staged go-live runbook

Nothing here has been run. Steps 1 and 2 are the owner's; the rest is one command each.
The whole point is that the RM12 test payment happens once, with everything else already
in place, and can be undone.

## 0. What is already staged

The webhook is subscribed to exactly four events: `membership.activated`,
`membership.updated`, `payment.succeeded`, `payment.failed`. If `membership.activated` is
ever removed from that list, no link row is ever created, and every later payment on that
link resolves to nothing and retries until Whop gives up. Check the list with
`whop webhooks get hook_I5E3OMjXvjzLA` before enabling it.

| Thing | State |
| --- | --- |
| Products + variants (ILWIR+, Pro, Elite) | created, hidden from the store page |
| Checkout configurations (ch_) | created, metadata `{source, tier}`, redirect to the app |
| Webhook `hook_I5E3OMjXvjzLA` | created, URL `/api/public/whop-webhook`, **disabled** |
| Webhook signing secret | captured, `WHOP_WEBHOOK_SECRET` |
| Code | branch `whop/membership-bridge`, not pushed, not deployed |
| Migration `20261222140000_whop_membership_provider_v1.sql` | written, **not applied** |

## 1. Owner: apply the migration - HARD GATE

Do not deploy step 2 before this is verified. The live enum has no `whop` and
`membership_whop_links` does not exist, so a deployed route would fail every insert on
the enum cast while still answering the request; that failure now returns 5xx (so Whop
retries rather than losing the sale), but it is still a broken deploy.

Supabase SQL editor, project for ilwirsports.app. It adds `'whop'` to
`membership_provider` and creates `membership_whop_links`. Additive only; no HitPay
row, function or policy is touched.

Check after: `select unnest(enum_range(null::membership_provider));` shows
`hitpay, manual, gift, whop`, and `select to_regclass('public.membership_whop_links');` is not null.

## 2. Owner: deploy the branch

Merge `whop/membership-bridge` and deploy the way the app normally ships (Hostinger).
The only new public surface is `POST /api/public/whop-webhook`.

Check after: `curl -i https://ilwirsports.app/api/public/whop-webhook` returns 400 or 405,
not 404. A 404 means the route did not ship.

## 3. Set the environment - BEFORE the webhook is switched on

The three `WHOP_PLAN_*` ids must be set here. Without them every activation is refused
with 400 `unknown_plan` (fail-closed by design), so switching the webhook on first just
produces refused deliveries.

On the server, alongside the existing secrets:

```
WHOP_API_KEY=apik_...        # the Ilwirsports key
WHOP_WEBHOOK_SECRET=ws_...
WHOP_PLAN_PLUS=plan_8tQn4MmBinkrV
WHOP_PLAN_PRO=plan_1iOxJJMjdcsPu
WHOP_PLAN_ELITE=plan_ZizWVY86ApSTB
WHOP_API_VERSION=2026-12-18
```

Check after: restart, and confirm the app boots with them set (a missing
`WHOP_WEBHOOK_SECRET` makes every delivery 401, not an error page).

## 4. Prove the pipe without money

```
whop webhooks update hook_I5E3OMjXvjzLA --enabled=true
whop webhooks test hook_I5E3OMjXvjzLA --event membership.activated
whop webhooks deliveries hook_I5E3OMjXvjzLA --first 5
```

A test event carries no metadata, so the handler acknowledges it with 200 and writes
only a `membership_billing_events` row. That is the pass condition: 200, and one new
event row, and no membership change. If it 401s, the secret is wrong. If it 404s, the
route is not deployed.

## 5. The one real payment

Smallest proof: ILWIR+ at USD 2.70 (about RM12), one month.

- Buyer path: the app's membership page calls `createWhopCheckout({ userId, tier:'plus', returnUrl })`
  and opens the returned `purchase_url`. Server-side creation is what puts
  `supabase_user_id` in metadata; a bare `ch_XNoVh4PnEwVFw4S` link does not carry a user.
- Checkout shows the MYR equivalent (adaptive pricing is on).

## 6. Check after the payment

1. `whop webhooks deliveries hook_I5E3OMjXvjzLA --first 10` - `membership.activated` and
   `payment.succeeded` both 200.
2. `select * from membership_whop_links where user_id = '<user>';` - one row, status active,
   `whop_membership_id` and `whop_payment_id` populated.
3. `select tier, status, provider, period_end from memberships where user_id = '<user>';`
   - `plus`, active, provider `whop`.
4. In the app: the account shows ILWIR+.
5. Replay one delivery (`whop webhooks replay hook_I5E3OMjXvjzLA ...` or the dashboard) and
   confirm nothing doubles: still one link row, same `period_end`.

## 7. Rollback

In this order, and each step is independent:

1. `whop webhooks update hook_I5E3OMjXvjzLA --enabled=false` - stops all future writes.
2. `update membership_whop_links set status='inactive' where whop_membership_id='<id>';`
3. `update memberships set status='cancelled' where user_id='<user>' and provider='whop';`
   (or restore the previous tier if the account had one before).
4. Refund the USD 2.70 in the Whop dashboard. Refunds are dashboard-only.
5. The code can stay deployed: with the webhook disabled it writes nothing.

## 8. When a buyer is charged and gets nothing

One outcome takes money and grants no access: a member already holding that tier through
another provider (HitPay or a gifted membership) buys the same tier on Whop. The handler
records the event, returns 409 `tier_held_by_other_provider`, and writes nothing, because
converting the existing row would corrupt the other provider's billing. A 4xx is not
retried, so this needs a human:

1. Find it: `select * from membership_billing_events where provider='whop' and event_type like 'membership.%' order by processed_at desc limit 20;`
   and look for the buyer's `supabase_user_id` in the payload metadata.
2. Refund the Whop payment in the Whop dashboard (refunds are dashboard-only).
3. Or migrate deliberately: if the Whop purchase is the one that should stand, cancel the
   other provider's row first, then replay the delivery (`whop webhooks replay`).

Same procedure for a payment that arrives through one of the bare `ch_` example links:
it carries no `supabase_user_id`, so it is refused with 400 `payment_unattributed` and
needs the same manual reconciliation. Those links exist to demonstrate the API; selling
must go through the per-buyer configuration the app creates.

## 9. Known limits

- Products are hidden, so they do not appear on the store page; checkout links still work.
  Confirm with the first payment that hidden products can still be bought.
- The webhook URL is a guess until step 2 proves the route answers.
- No second source of truth: Whop writes `memberships` rows with `provider='whop'`; the
  HitPay pipeline and its intents/receipts are untouched. Folding Whop into the v2
  billing pipeline (cancel flow, receipts, dunning) is a later decision.
