# R104 - Spec 028 focused payment convergence (2026-11-28 MYT)

## Historical proof

- 2026-11-26 07:14:17 +0800: `6b9d4e53d747dba744f0d5a94372b4ee487c28ea` (`src/components/admin/payments/SecretCards.tsx`) contains `Switch to Live Real Money?`, `Confirmation Phrase Required`, `aria-label="Confirmation phrase"`, and `variant={targetMode === "live" ? "destructive" : "default"}`. `hitpay-settings.types.ts` defines `GO LIVE REAL MONEY`.
- 2026-11-26 17:54:58 +0800: `3f45d42196cc97cb3c2157d2df6f635a470e55e5` adds Store order-mode restrictions; `src/lib/store/order-effect-mode.ts` filters Sandbox rails to HitPay, refuses manual payment effects on non-live orders. The R34 review title explicitly says not release approved.
- 2026-11-28 05:27:36 +0800: `b7d22b50929533b8f13d7353a1a40712a0cd3470` auto-confirms Live previews and programmatically sends the required phrase in `PaymentConfigurationPanel.tsx`.
- 2026-11-28 14:26:54 +0800: `b78c91a2f52f99d90326c761756a2f52fc2a2633`, migration `20261128140000_spec028_sandbox_store_isolation.sql` makes runtime readiness Sandbox Store HitPay-only. The public projection is a change hint; the runtime RPC is the authority.
- R103 `fe32eb306dc87897d328a00ddcd9e1673126d9cc` is the new baseline; retain its recovery and delivery isolation.

## Production read-only evidence

- Owner annotation order `56079d81` was pending, `payment_mode=sandbox`, MYR 33.25; the associated product has all three rail toggles true.
- The native control authority reports Sandbox, configured=true and enabled=true for HitPay, WhatsApp and DuitNow. Runtime authority reports HitPay ready, both manual rails false, accepting domains `store` only. The public projection agrees. Store sandbox release is enabled. No credentials printed or changed; no mode, order, bank transfer or payment mutation performed.
- R102 isolates HitPay simulation from real fulfilment, and its settlement evidence is specific to HitPay. Removing just the UI filter or changing public readiness booleans would be unsafe and still would not provide a working manual Sandbox flow.

## Implemented and source-tested

- Restore destructive Live styling and explicit typed confirmation on the exact server preview; UI and MCP still use `managePaymentConfiguration` and the same revision/token/actor/probe checks. Sandbox return retains existing audited preview-confirm behavior.
- Read model exposes actual configured flags separately from runtime readiness and accepted domains. Admin distinguishes configured-but-held from missing setup.
- Same-client invalidation for payment settings, rail queries, product rails and bank QR on confirmed writes; existing Realtime subscriptions remain authoritative hints. Customer checkout keeps verified tiles and Pay button in place during successful background revalidation while preventing any unverified payment action. QR image is discarded while its destination is being revalidated; no routine checking text; actionable failure and retry retained.
- Test-first failures reproduced both Live auto-confirm and disappearing Pay control. Final targeted regression command: 11 suites, 94 passing, exit 0 (includes WhatsApp, QR, configuration, domain matrix, MCP, payment authority and entrypoint tests). Updated stale QR fixtures to current R103 recovery and quote interfaces; no production guard relaxed.

## Open acceptance gates

T119/T120/T123 in tasks.md: isolated manual Sandbox transaction and review paths (including guest), full Live domain release, real authenticated two-client sync and p95 latency, provider proof. No claim that manual rails are restored or all modes accept money. Keep existing safety release gates and historical orders. UI repair requires deployed fingerprint check, then owner browser verification.
