# Whop membership bridge (branch `whop/membership-bridge`)

Whop sells the membership; ILWIR keeps the app, the database and the users.
HitPay is untouched and remains the store's processor.

## What exists in Whop today (business Ilwirsports, biz_Zp2HvlKunbLxyr)

| Tier | Product | Variant (plan) | Price |
| --- | --- | --- | --- |
| ILWIR+ | prod_cBZFsWYmF7PKt | plan_8tQn4MmBinkrV | USD 2.70 / 30 days |
| Pro | prod_NhlsbXOFzPVkN | plan_1iOxJJMjdcsPu | USD 6.50 / 30 days |
| Elite | prod_IFdEpRtrCT5K9 | plan_ZizWVY86ApSTB | USD 13.25 / 30 days |

Prices are USD because Whop variants reject MYR (`'MYR' is not a valid value for currency`).
Adaptive pricing is on, so a Malaysian buyer sees the MYR equivalent at checkout.
The USD figures are the RM12 / RM29 / RM59 tiers converted, not a price rise.

Example checkout configurations (metadata `{source: ilwir_web, tier}`, redirect back to
`https://ilwirsports.app/membership?whop=success`):

- ILWIR+  ch_XNoVh4PnEwVFw4S  https://whop.com/checkout/ch_XNoVh4PnEwVFw4S/
- Pro     ch_GkPmjxvnGHZpxQ1  https://whop.com/checkout/ch_GkPmjxvnGHZpxQ1/
- Elite   ch_Wwomq7UeRtynR5c  https://whop.com/checkout/ch_Wwomq7UeRtynR5c/

Per-buyer checkouts are created at runtime by `createWhopCheckout()` in
`src/lib/whop.server.ts`, because the Supabase user id has to travel in `metadata`.
The three `ch_` links above are examples for testing the API only: a payment made through
one of them carries no user id, so the webhook refuses it with 400 `payment_unattributed`
rather than granting access to nobody. Selling goes through the app-created configuration.

## Webhook

- Endpoint: `https://ilwirsports.app/api/public/whop-webhook` (route file is
  `src/routes/api.public.whop-webhook.ts`, which TanStack exposes at
  `/api/public/whop-webhook` - confirm the public path the router generates before
  enabling the webhook).
- Whop webhook id `hook_I5E3OMjXvjzLA`, created **disabled** (`enabled: false`)
  because the route is not deployed yet. Turn it on only after deploy.
- Events: `membership.activated`, `membership.updated`, `payment.succeeded`, `payment.failed`.
- API version pinned: `2026-12-18`.
- Signature: Standard Webhooks. Signed content `${webhook-id}.${webhook-timestamp}.${raw body}`,
  HMAC-SHA256 keyed with the base64 remainder of the `ws_` secret, compared against
  `webhook-signature: v1,<base64>`.
- The signing secret is `WHOP_WEBHOOK_SECRET`, shown once at creation.

## Activation path, and the one thing that needs the owner

The existing membership pipeline is HitPay-shaped at the SQL level:
`memberships.provider` is the enum `membership_provider ('hitpay','manual')`, and
`membership_paid_return_v2()` requires `i.provider='hitpay'` and `e.provider='hitpay'`.
A Whop payment therefore cannot ride that function without a schema change.

`supabase/migrations/20261222140000_whop_membership_provider_v1.sql` does the minimum:
it adds `'whop'` to the enum and creates `membership_whop_links` as the idempotency
anchor (unique on `whop_membership_id`, unique on `whop_payment_id`). It does not touch
any HitPay row, function or policy.

**This migration is written but NOT applied.** It is the owner's call to run it in the
Supabase SQL editor, and to decide whether Whop should later be folded into the v2
billing pipeline (intents, receipts, cancel flow) rather than living beside it.

## Environment

```
WHOP_API_KEY=apik_...          # server only
WHOP_WEBHOOK_SECRET=ws_...
WHOP_PLAN_PLUS=plan_8tQn4MmBinkrV
WHOP_PLAN_PRO=plan_1iOxJJMjdcsPu
WHOP_PLAN_ELITE=plan_ZizWVY86ApSTB
WHOP_API_VERSION=2026-12-18
WHOP_ACCOUNT_ID=biz_Zp2HvlKunbLxyr   # events from any other business are refused
```

## Not done

- No deploy, no migration applied, no webhook enabled.
- No real payment has been made; the smallest proof is one ILWIR+ checkout at USD 2.70.
- The Whop Checkout element (embedded, on an ILWIR page) has not been wired; its docs
  page did not load. Today's checkout is a hosted Whop page with the ILWIR branding
  Whop allows.

## The embedded checkout (answers: can we keep the buyer inside ILWIR)

Yes. Read from the packages themselves (`@whop/elements-react` 1.10.0, `@whop/elements`
1.10.0, and the older `@whop/checkout` 0.7.0) and from
`docs.whop.com/payments/checkout-embed`, which loads.

- Mounts on a React route in our app: `<WhopElements elements={loadWhop()}><Checkout ... /></WhopElements>`.
  It renders in an iframe on our page, not a redirect.
- It takes `plan` (a `plan_` id), `items` (several plans), or `checkoutConfiguration`
  (a `ch_` id, which seeds its own metadata, affiliate code, redirect and payment methods).
- **Per-buyer metadata: yes**, and it is used for identity only: the handler derives the
  tier from the plan id (`whopTierForPlan`) and rejects an unknown plan, so a browser
  that sends `tier: "elite"` on the plus checkout gets a 400, not elite.
  Per-buyer metadata itself: `metadata` is a first-class option, up to 40 string pairs,
  recorded against the order and read back on the payment. It is set at create only.
  A `ch_` configuration can carry it too, and an option passed beside a configuration
  wins field by field. So the Supabase user id can ride from the browser with no extra
  server round trip - though creating the configuration server-side stays the safer path.
- Styling is a theme (`light`/`dark`/`system`) plus `appearance`/`themeOptions`:
  `accentColor` (hex or a named palette), `backgroundColor`, `borderRadius`, `buttonText`,
  `highContrast`, and the `styles` object on the older embed. Arbitrary CSS is not exposed;
  it cannot be made to look exactly like our own components, but it can carry the palette
  and shape.
- `returnUrl` comes back with `payment` and `status` (`succeeded`/`failed`/`canceled`)
  appended - the page must branch on `status`, and fulfilment must come from the webhook,
  not from the browser callback. `onComplete` is for pixels only.
- Apple Pay / Google Pay buttons need the domain registered through Whop's Domains API;
  plain card and local methods do not.

Sketch, to paste once the packages are installed (`npm i @whop/elements-react @whop/elements`):

```tsx
import { WhopElements, Checkout } from "@whop/elements-react";
import { loadWhop } from "@whop/elements";

export function WhopMembershipCheckout({ planId, userId, returnUrl }: {
  planId: string; userId: string; returnUrl: string;
}) {
  return (
    <WhopElements elements={loadWhop()}>
      <Checkout
        plan={planId}
        metadata={{ supabase_user_id: userId, source: "ilwir_web" }}
        returnUrl={returnUrl}
      />
    </WhopElements>
  );
}
```

The packages are deliberately NOT added to `package.json` on this branch: adding a
dependency without updating the lockfile would break `npm ci` on deploy. Installing them
is a one-line change to make when the embed is wired for real.
