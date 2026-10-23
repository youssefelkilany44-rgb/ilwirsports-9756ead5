# HitPay — latest official material (T114)

**Accessed 2026-10-22.** Every claim below is from an official HitPay source; the URL and the page's own
"last modified" date are given. Anything not from an official source is marked as such and is not load-bearing.

This document exists because `HITPAY_FLIP_PROMPT.md` is a one-time occasion prompt that runs once, after
Phase D = 100%. If the platform moved between now and then, the flip must not be executed on stale facts.
Read this before the flip.

---

## 1. Hosts

| Environment | API base | Dashboard |
|---|---|---|
| Sandbox | `https://api.sandbox.hit-pay.com` | `https://dashboard.sandbox.hit-pay.com` |
| Production | `https://api.hit-pay.com` | `https://dashboard.hit-pay.com` |

Hosted checkout is a **different** host from the API: `https://securecheckout.sandbox.hit-pay.com/...` and
`https://securecheckout.hit-pay.com/...`. The `url` returned by the create call already carries the right
one — never build it by string substitution.

Source: <https://docs.hitpayapp.com/apis/guide/online-payments> (last modified 2026-06-03), the "Endpoint"
section. Dashboard hosts from the API overview page, <https://docs.hitpayapp.com/apis/overview> (last
modified 2026-04-18).

**Repo check — no drift.** `src/lib/hitpay-mode.ts:25` returns
`mode === "live" ? "https://api.hit-pay.com" : "https://api.sandbox.hit-pay.com"`. Matches.

## 2. Authentication

- Header: `X-BUSINESS-API-KEY`.
- Key location: Dashboard → **Settings → Payment Gateway → API Keys**.
- `Content-Type: application/x-www-form-urlencoded` on create (the body is form-encoded, not JSON).
- `X-Requested-With: XMLHttpRequest` is also sent in every official sample and the docs list a missing header
  as a cause of "Invalid Business API Key".

Source: same online-payments page, "Authentication" and "Request Parameters".

**Repo check — no drift.** `src/lib/commerce-payment.server.ts:64` and `src/lib/entry-checkout.server.ts:154`
send both headers and a `URLSearchParams` body.

## 3. Payment methods relevant to this account (MYR)

This account is Malaysian (`currency: "MYR"` is the default across the order and club-fee paths), so the
Malaysia column is the one that matters.

| Enum | Display | Online | In-Person | Recurring | Refunds | **Sandbox** |
|---|---|---|---|---|---|---|
| `card` | Visa, Mastercard, Apple Pay | Yes | Yes | Yes | Yes | **No** |
| `fpx` | FPX Online Banking | Yes | No | No | Yes | **No** |
| `duitnow` | DuitNow | Yes | Yes | No | No | **No** |
| `grabpay_direct` | GrabPay | Yes | Yes | Yes | Yes | Yes |
| `shopee_pay` | ShopeePay | Yes | Yes | Yes | Yes | Yes |
| `touch_n_go` | Touch 'n Go eWallet | Yes | Yes | Yes | No | No |
| `atome` | Atome | Yes | No | No | Yes | Yes |

Sandbox-available enums, from the "Sandbox Testing" section of the same page: `card`, `paynow_online`,
`shopee_pay`, `grabpay_direct`, `grabpay_paylater`, `atome`, `ifpay_qris`. Note `paynow_online` and
`ifpay_qris` are not Malaysian methods — they appear in the sandbox list because the list is global.

**The contradiction worth knowing about.** The global "Sandbox Testing" table says `card` → "Use test card
`4242 4242 4242 4242`". The Malaysia table says `card` sandbox = **No**. These two tables disagree for a
Malaysian account. The conservative reading — and the one to plan against — is that **a Malaysian sandbox
cannot exercise a card payment**, and the `4242…` instruction applies to accounts whose market has card
sandbox enabled (Singapore's table also says No for `card`, so the honest answer is that nobody's table says
Yes). Do not promise the owner a sandbox card test. Plan the card test as a live RM 1 charge.

Also note: **`fpx` and `duitnow` cannot be tested in sandbox at all**, and `duitnow` does not support refunds.
The live checklist's "Card, FPX and DuitNow on" line therefore describes three things that are only ever
verified in production.

Source: <https://docs.hitpayapp.com/apis/guide/payment-methods-reference> (last modified 2026-07-29).

**Repo check — no drift, and the choice is already correct.** `src/lib/entry-checkout.server.ts:151` and
`src/lib/flex-leagues.functions.ts:850` both deliberately omit `payment_methods[]`, with comments recording
that forcing it caused 422s on sandbox accounts. The docs confirm the behaviour: "If you omit
`payment_methods[]`, all payment methods enabled for your account will be shown." `membership-billing.functions.ts:704`
forces `["card"]`, which is correct for a recurring rail — only `card` supports recurring in MYR.

## 4. Create payment request

```
POST https://api.sandbox.hit-pay.com/v1/payment-requests   (or api.hit-pay.com in production)
```

Mandatory: `amount`, `currency`. Notable optional fields: `payment_methods[]`, `email`, `purpose`, `name`,
`reference_number`, `redirect_url`, `allow_repeated_payments`, `expiry_date` (SGT).

Response includes `id`, `url`, `status` (`pending`), `amount`, `currency`, `reference_number`,
`payment_methods`, `redirect_url`, `created_at`, `updated_at`.

The `redirect_url` receives `reference` (the payment request id) and `status` as query arguments.

**Rate limits** (new since the last integration pass): **400 requests/minute general**, and **70
requests/minute on payment-request creation** as a separate limit. The docs explicitly say to use webhooks
rather than polling for status, and to treat API status checks as a fallback.

Source: same online-payments page, "Request Parameters" / "Response" / "API Rate Limits".

## 5. Webhooks

### 5.1 Registration moved to the dashboard

Webhook endpoints are registered in the dashboard: **Developers → Webhook Endpoints → New Webhook**, then
subscribe to `payment_request.completed` (and any other events needed).

**The `webhook` parameter on the create call is deprecated and must not be used.** The docs' own FAQ:
*"Do I pass a webhook URL in the API request? No. The `webhook` parameter in the payment request API is
**deprecated** and should not be used."*

Source: same online-payments page, "Register Your Webhook" and the FAQs.

**Repo check — DRIFT. See §8, NEW-TASK T190.** Three call sites still send `webhook:` in the create body:
`src/lib/commerce-payment.server.ts:68`, `src/lib/entry-checkout.server.ts:141`,
`src/lib/club-fees.functions.ts:236`.

### 5.2 Headers and signature

| Header | Value |
|---|---|
| `Hitpay-Signature` | HMAC-SHA256 of the **raw JSON body**, keyed by the endpoint's **salt** |
| `Hitpay-Event-Type` | e.g. `completed` |
| `Hitpay-Event-Object` | e.g. `payment_request`, `charge` |
| `User-Agent` | `HitPay v2.0` |

Verification is `hash_hmac('sha256', rawBody, salt)` compared to the header — a plain equality check, no
timestamp, no nonce. The salt comes from the dashboard and is **per endpoint**, not per account: the FAQ on
signature mismatch says "Ensure you are using the correct salt value from the correct environment (Sandbox
or Production)".

Documented event families (the repo's own `.claude/skills/hitpay/references/webhook-events.md` lists the
same set, and `hitpay trigger --list` reports **18 event types**):

- `payment_request.completed`, `payment_request.failed`
- `charge.created`, `charge.updated`
- `payout.created`
- `transfer.created` / `updated` / `processing` / `scheduled` / `paid` / `failed` / `canceled`
- `order.created`, `order.updated`
- `invoice.created`

Source: same online-payments page, "Webhook Payload" / "Validating the Webhook"; event list from the repo
skill reference, which matches the docs' webhook-events screen.

**Repo check — no drift, and the repo is ahead of the docs.** `src/routes/api.public.webhooks.hitpay.ts:534`
reads the signature case-insensitively and `:616-617` read `hitpay-event-object` / `hitpay-event-type`.
`src/lib/hitpay-mode.ts` resolves **multiple** per-endpoint salts from a comma-separated
`HITPAY_{MODE}_WEBHOOK_SALT` with the API salt last, which is more than the single-salt model the docs
describe and is pinned by `src/test/hitpay-multi-endpoint-salt-017.test.ts`. Keep it.

### 5.3 IP allowlist

If a WAF or firewall sits in front, whitelist:

- Production: `3.1.13.32`, `52.77.254.34`
- Sandbox: `54.179.156.147`

A "webhook status: failed" in the dashboard with no corresponding error in the app log is the signature of
this, not of a bug.

Source: same online-payments page, FAQs.

### 5.4 QR abandonment

QR payments (PayNow, GrabPay, …) **cannot be cancelled** — there is no cancel endpoint. PayNow QR codes are
valid 5 minutes, but a scanned code can still complete after that. HitPay's own recommendation: treat the
payment as pending on QR creation and consider it abandoned if no webhook arrives within **10–15 minutes**.

Source: same online-payments page, FAQs.

## 6. Test cards (sandbox)

| Result | Number | Expiry | CVC |
|---|---|---|---|
| Success | `4242 4242 4242 4242` | any future | any 3 digits |
| Declined | `4000 0000 0000 0002` | any future | any 3 digits |

QR methods are tested by scanning the generated QR with a phone camera, which simulates success.

Source: <https://docs.hitpayapp.com/apis/guide/payment-methods-reference>, "Sandbox Testing".

**Caveat carried over from §3:** the `card` row here conflicts with the Malaysia table. Treat the live RM 1
charge as the only card test that counts for this account.

## 7. HitPay CLI (new since the last integration pass)

Official CLI, MIT, `npm install -g @hit-pay/cli` (or `npx @hit-pay/cli`). Node 18+. **Beta, v0.1.0.** If the
npm package 404s, install from source: `git clone https://github.com/hit-pay/cli.git`.

Credentials live in `~/.hitpay/config.json` with `0600`; `HITPAY_API_KEY` and `HITPAY_ENVIRONMENT` override
them. **The CLI defaults to sandbox** and needs an explicit `--env production` or
`hitpay config set environment production` to move real money.

The two commands that matter for this repo's webhook work:

```bash
hitpay listen --forward-to http://localhost:3000/api/webhooks   # tunnel + auto-register an endpoint
hitpay trigger payment_request.completed                         # signed payload, no live traffic needed
```

`trigger` posts a **signed** payload, so it exercises the signature verification, not just the handler body.
That is the piece the current tests cannot do end to end. `hitpay trigger --list` shows all 18 event types.

Sources: <https://docs.hitpayapp.com/apis/guide/cli> and <https://github.com/hit-pay/cli>.

**Not installed here, deliberately.** Phase B forbids adding a dependency. The CLI is a global tool, not a
project dependency, so it is available to the owner without touching `package.json` — but installing it is
an owner action, not a lane action.

## 8. HitPay MCP connector and agent skills (new since the last integration pass)

Two separate official things, both from `hit-pay`:

**MCP server — `npx hitpay-mcp`**, advertised as **39 tools** (the marketplace listing enumerates 20; the
discrepancy is unresolved, so treat 39 as the vendor's headline and 20 as the verified floor). Read tools
include `get_account_status`, `get_balances`, `get_payment_request`, `list_payment_requests`,
`list_charges`, `get_charge_detail`, `list_customers`, `get_customer`, `list_invoices`,
`list_subscription_plans`, `list_static_qrs`, `get_supported_qr_methods`, `get_account_info`. Create tools
include `create_payment_request`, `create_customer`, `create_invoice`, `create_embedded_qr`,
`create_static_qr`, `create_webhook_event`, `create_recurring_billing`.

The vendor's own security posture is worth copying: **reads + reversible creates in scope; refunds,
deletes, transfers and cancels excluded** because they are destructive or move money. Any ILWIR-side MCP
surface that wraps payments should hold the same line.

**Claude Code plugin — `hit-pay/claude-code-plugin`**, installable as
`/plugin marketplace add hit-pay/claude-code-plugin` then `/plugin install hitpay@hitpay-plugins`. Ships 5
skills (payment integration, webhook handler, payment methods, embed UI, QR checkout), 4 commands
(`/hitpay:init`, `/hitpay:methods`, `/hitpay:webhook-test`, `/hitpay:qr-checkout`) and an `.mcp.json`.
Reads `HITPAY_API_KEY` and `HITPAY_SALT` from the environment.

**Agent skills for other editors — `npx skills add hit-pay/agent-skills`.**

**Repo check — no action needed.** This repo already has `.claude/skills/hitpay/` with a `SKILL.md` and
three references (`payment-request-api.md`, `refunds.md`, `webhook-events.md`). The vendor plugin is not
installed and Phase B forbids adding dependencies. The repo's own skill is the one to keep current; the
vendor plugin is an owner convenience, not a requirement.

Sources: <https://www.mcpworld.com/zh/detail/c4ce4e690b7480fd51ef8e25912ed36a> (a third-party marketplace
listing of the official `hit-pay` plugin, published 2026-03-17 — **not an official HitPay domain**, so the
tool names here are the marketplace's enumeration and should be re-verified against
`npx hitpay-mcp --help` before anyone relies on a specific name) and <https://github.com/hit-pay/cli>.

## 9. What changed vs. what this repo was built against

| Finding | Affects | Verdict |
|---|---|---|
| `webhook` param on create is deprecated | `commerce-payment.server.ts`, `entry-checkout.server.ts`, `club-fees.functions.ts` | **NEW-TASK T190** |
| Rate limits published (400/min, 70/min create) | nothing — no polling loops found | Note only |
| CLI exists (`@hit-pay/cli`, beta) | nothing | Owner convenience |
| MCP server + Claude plugin + agent skills exist | nothing | Owner convenience |
| Malaysia `card`/`fpx`/`duitnow` have **no** sandbox | `hitpay-live-checklist.md` | Correct the checklist |
| IP allowlist published | deployment/WAF, not app code | Note in the flip prompt |
| QR cannot be cancelled; 10–15 min abandonment window | any QR expiry UX | Note; no current QR cancel flow found |

**Nothing here changes `src/lib/hitpay-mode.ts` or the webhook route's verification.** Those two are
already correct, and the salt resolution is ahead of the documented model. The one code-level consequence
is the deprecated parameter, raised as T190.

## 10. NEW-TASK raised by this research

**T190 [US3] [HP] Stop sending the deprecated `webhook` parameter on payment-request creation.**

The three call sites still pass `webhook: ${origin}/api/public/webhooks/hitpay` in the form body. HitPay
now documents that parameter as deprecated and "should not be used"; delivery is governed entirely by the
dashboard-registered endpoints. Leaving it is not immediately fatal — an ignored parameter is ignored — but
it is a false promise in the code: a reader concludes the URL in that line is what delivers the event, when
in fact nothing in the create call does. If the dashboard endpoint is ever removed or renamed, this line
makes the code look correct while every payment silently stops confirming.

The fix is to delete the parameter from all three bodies and add a comment at each site naming the
dashboard path (**Developers → Webhook Endpoints**) as the only place delivery is configured. It touches
`hitpay-mode.ts`'s callers, so per T114's own rule it is a NEW-TASK rather than an in-lane edit, and it must
not be bundled into the flip prompt.
