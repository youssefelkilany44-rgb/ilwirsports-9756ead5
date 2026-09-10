# Luna Execution Packet

## Start and scope

Worktree: `D:/app/ilwirsports2/_codex_work/conv-root-integration`.
Branch: `codex/commerce-kernel-convergence-0910`.
Baseline: `ea6d75d9d2bfdbec2fdf7fc29fe1c5820606df46`.

Authorized runtime files are the HitPay webhook, idempotency, payment audit, membership
billing, signed-action server/route, plus guest checkout/notify/FCM only for a reproduced defect.
Tests belong under the release boundary test files. SQL additions belong under
`supabase/drafts/release-0910/`. Do not broaden into UI, pricing, tiers, realtime, imports,
competition, admin redesign, or commercial Barakah.

## Required local gates

Run focused signed-action, guest-checkout-payment-resume, wave1 money webhook, HitPay retry/paid
order, and membership fail-closed tests; then the complete unit project once. Run the exact
TypeScript no-emit command, build after checking prebuild requirements, owner SQL verification,
and disposable commerce migration precheck. Record UTC, role, viewport, command, expected,
observed, negative control, artifact, and remaining dependency in the evidence index.

Do not run TestSprite credits or provider requests. A local HTTP 200, build, sync, or editor
state is not deployment or database proof.

## Environment names

`SIGNED_ACTION_SECRET`, `SIGNED_ACTION_ORIGIN`, `PUBLIC_APP_ORIGIN`, `VITE_SUPABASE_URL`,
`VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `HITPAY_MODE`, `HITPAY_API_KEY`,
`HITPAY_SALT`, `HITPAY_SANDBOX_API_KEY`, `HITPAY_SANDBOX_SALT`, `HITPAY_LIVE_API_KEY`,
`HITPAY_LIVE_SALT`, `HITPAY_DEBUG`, and `CRON_SECRET`. Values must remain in runtime secret
storage and never enter docs, logs, tests, artifacts, or prompts.
