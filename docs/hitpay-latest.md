# HitPay official-material check — 2026-10-22

Spec 022 T114. Evidence: official documentation fetched on 2026-10-22; repository source inspected locally.
This is research, not provider or deployed proof. HitPay remains SANDBOX. The canonical procedure remains
[the live flip runbook](../specs/016-launch-money-and-growth/HITPAY_LIVE_FLIP_RUNBOOK.md).

## Environments and sandbox tests

The official sandbox guide separates sandbox and production accounts and keys. Its API hosts agree with
`src/lib/hitpay-mode.ts`: sandbox `https://api.sandbox.hit-pay.com`; production `https://api.hit-pay.com`.
Its dashboard links are `https://dashboard.sandbox.hit-pay.com` and `https://dashboard.hit-pay.com`.
The published sandbox method list does not establish Malaysian FPX or DuitNow sandbox coverage; do not
claim that a simulated PayNow payment proves either Malaysian rail.

The guide supplies success Visa `4242 4242 4242 4242` and decline Visa `4000 0000 0000 0002`, with a future
expiry and any three-digit CVC. These are published test fixtures, never live payment instructions.
Phase B did not use a card or create a provider transaction.

Source: [official sandbox guide](https://docs.hitpayapp.com/apis/guide/sandbox), accessed 2026-10-22;
full content retrieved from its `.md` representation because the HTML extraction returned navigation only.

## Dashboard event webhooks

The official events guide specifies `Hitpay-Signature`: HMAC-SHA256 of the **raw JSON body**, keyed by the
**endpoint's salt**. `Hitpay-Event-Object` identifies the object and `Hitpay-Event-Type` the event operation.
This must not be confused with the legacy payment-request callback's payload `hmac` calculation.
The local handler already has distinct raw-header and payload-HMAC verification paths and separate salt
resolution; generic examples using only `HITPAY_SALT` must not replace that logic.

The documented events include `payment_request.completed`, `payment_request.failed`, `charge.created`
(successful payment), `charge.updated` (full or partial refund), `recurring_billing.method_attached`,
`recurring_billing.method_detached`, and `recurring_billing.subscription_updated`. The canonical runbook's
five selected events are present in that list. Do not register every event merely because it exists.
Registration requires an HTTPS public destination. No endpoint was registered or changed here.

Source: [official event guide](https://docs.hitpayapp.com/apis/guide/events), accessed 2026-10-22.

## CLI: documented, not installed here

HitPay documents `@hit-pay/cli`, Node 18+, Windows support, `hitpay listen` and `hitpay trigger`.
The page labels the CLI beta and warns its npm publication may be unavailable. It defaults to sandbox;
its environment vocabulary is `sandbox` / `production`, unlike this app's `sandbox` / `live`.
`Get-Command hitpay -ErrorAction SilentlyContinue` returned no command in this session. That establishes
PATH availability only; no exhaustive machine-wide installation claim is made. Nothing was installed.
`listen` registers a temporary webhook, so it is an external mutation, not a read-only diagnostic.

Source: [official CLI guide](https://docs.hitpayapp.com/apis/guide/cli), accessed 2026-10-22.

## Hosted MCP versus developer plugin

The hosted server is `https://mcp.hit-pay.com/`, authenticated by business-scoped OAuth with owner/admin
authorization. Its documentation lists read tools for sales, charges/refunds, payouts, balances, orders,
invoices, payment links and account readiness; optional BillPay reads depend on business access. Its
four create tools make payment links, invoices, products and recurring plans. It excludes refunds,
transaction cancellation, transfers, paying bills and settings changes. It does **not** support sandbox.
No connector was connected or invoked. Do not use it for the Phase D sandbox matrix.

Source: [official hosted MCP guide](https://docs.hitpayapp.com/apis/guide/mcp-server), accessed 2026-10-22.

The separate Claude Code developer plugin uses API credentials, defaults to sandbox and documents
integration-focused API tools and skills. It is not the hosted business OAuth connector. Its source is
`hit-pay/claude-code-plugin`. Nothing was installed, authorized or tested locally.

Source: [official developer plugin guide](https://docs.hitpayapp.com/apis/guide/claude-code-plugin), accessed 2026-10-22.

## Agent skills and local compatibility

HitPay documents `hit-pay/agent-skills` for code generation, payment requests, QR/redirect UI, webhooks
and refunds. Such instructions do not themselves provide live API access. The repository already has
`.claude/skills/hitpay/SKILL.md`; its generic key names and Next.js examples are reference material,
not this TanStack Start app's environment contract. Keep `HITPAY_LIVE_API_KEY`, `HITPAY_LIVE_SALT`,
`HITPAY_LIVE_WEBHOOK_SALT` and their sandbox counterparts as defined by `hitpay-mode.ts`.

Source: [official agent-skills guide](https://docs.hitpayapp.com/apis/guide/ai-skills), accessed 2026-10-22.

## Findings and release boundary

- No provider API or application handler change is justified by this documentation check alone.
- The hosted MCP is unsuitable for sandbox QA. The CLI/plugin are optional developer tooling, not exit gates.
- The five runbook webhook topics and two API hosts remain supported by the reviewed documentation.
- Dashboard screenshots, enabled Malaysian rails, recurring entitlement, valid delivery, retry/refund
  behavior and real inbox delivery remain Phase D / occasion checks. None was proved by this research.
- NEW-TASK: none from this pass. Re-read official material before the owner-gated live occasion; compare
  observed payloads with existing handler tests before proposing any payment-path modification.
- TIER PERK IDEA: payment integrity and refunds are identical across tiers. No tier perk was implemented.
