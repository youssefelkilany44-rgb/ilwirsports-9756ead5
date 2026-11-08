# Remote MCP uptime, reconnection and payment readiness — Phase D checklist

## Verified on 2026-11-09 (Malaysia local time)
- Live `https://ilwirsports.app/mcp` responded HTTP 401 in ~5.15 seconds to an unauthenticated GET. This is an expected OAuth challenge and **not evidence that authenticated writes work**.
- Connected ILWIR SPORTS `echo` succeeded. Store product, variant, package and shipping read tools responded. `store_set_variants` confirmed 30 prices with audit 4ba7e113-67ff-4c80-8429-77e76707d420.
- `admin_payments_health` returned current `sandbox`, `ready=true`; sandbox credentials present; runtime live credentials reported ready from encrypted vault. Live environment-variable names were unset, which is not necessarily an error because vault is the preferred source. **Do not switch to live without the admin confirmation phrase and the built-in real API credential probe.**
- 105 payment + checkout + DuitNow + webhook regression tests passed; 5 real Docker-dependent webhook tests were SKIPPED because no Docker daemon was available. Tests are local, not a bank or provider receipt.
- Existing source in `src/lib/hitpay-settings.server.ts` checks admin privilege and demands an explicit go-live phrase; validates saved live credentials and performs a live provider read-only probe before mode change. `HitpaySettingsPanel.tsx` shows current mode and provides reversal.
- Live store settings via authenticated `admin_select`: HitPay, WhatsApp and DuitNow flags are enabled, but `hitpay_settings.duitnow_qr_verified_at` is NULL. The public QR API refuses an unverified QR, so manual store DuitNow collection is **not verified ready**. Do not substitute a sports-session QR for the store merchant QR.
- The owner has NOT authorized a live payment/real-money charge. Zero live transactions were initiated in this pass.

## Availability contract
A remote MCP server cannot guarantee a connector remains authenticated **forever**. Access-token expiration, refresh-token rotation, consent revocation, issuer outage, host outage, network, client cache and schema refresh can all affect availability. OAuth is defined in MCP 2026-07-28 and 2025-11-25 specs; clients may request `offline_access` only when supported, must store refresh tokens securely and must not assume the authorization server will issue them. Never extend token lifetimes indefinitely or bypass revocation.

Source of truth: `src/lib/mcp/index.ts` is served on production hosting independently of the user's PC. Keep `https://ilwirsports.app/mcp` and issuer public and HTTPS-only. Once authenticated, `echo` establishes application authorization rather than simple TCP reachability. A 401 from an unauthenticated probe means the route and auth guard are responding, not that an expired client token renewed.

New `.github/workflows/mcp-availability-monitor.yml` is a scheduled 15-minute, retried, anonymous HTTP boundary check. Expected 200/401/403/405; repeated 5xx/404/timeouts fail GitHub Actions. It cannot test client refresh or guarantee an SLA. GitHub schedules can be delayed. Configure platform CI failure notifications according to owner preference, and separately capture authenticated `echo` health, p50/p95 latency, 401 refresh failures, authorization revocations and tool registry changes. Keep token details out of logs.

## Merchant operations acceptance
- `store_manage_kit_prices`: exact preview+confirm (product base 3500; packages and 30 variants 3500/7500/11000 cents). Staff role only, stable IDs, stale hash and one atomic audited transaction. Legacy live app editor refuses because catalog apparel gender/age group have not been verified; this dedicated operation changes **only monetary fields** and does not invent those metadata attributes.
- `store_manage_shipping_policy`: action=list -> all configured rates; preview and confirm accepts one `region` (MY/SG/ID/TH/BN/INTL), `rate_cents` and `free_above_cents` (null allowed). Confirm enforces complete snapshot, staff auth, one-row upsert, audit and idempotency. Owner's current requirement MY=0 with no threshold; other regions must remain untouched until explicitly requested. Later examples: MY=500 means RM5, SG/ID/TH=2000 means RM20, INTL=5000 means RM50. The examples are **not executed price changes**.
- Checkout's country dropdown uses configured live `shipping_rates`, and server quote uses that country's matched rate. A missing foreign rate triggers `QUOTE_SHIPPING_UNAVAILABLE`; do not silently use Malaysian shipping for a foreign parcel.
- Existing orders, refunds, inventory, payment settings, customer messages and purchased price snapshots are not updated by either merchant RPC.

## HitPay go-live verification
1. Confirm correct sandbox and live vault keys via admin UI, not by printing values; verify `admin_payments_health` with an audit reason. Keys and webhook HMAC salts must be mode-specific.
2. Confirm sandbox payment-request creation, success/failure/expiration, idempotency, asynchronous webhook signature verification, paid-state transition, dedupe, receipt, refund accounting and order cleanup in an isolated test account. Store any sandbox test order references separately, avoid real inventory/fulfilment.
3. Ensure admin toggle explicitly requests `live`, demands the exact phrase and receives live-credential provider probe success. Do not switch merely because the UI says ready. Mode and source must roundtrip readback.
4. Verify the live provider dashboard has the production webhook endpoint and correct HMAC salt; sandbox and live use different API bases and credentials. Do not create a live charge unless the owner explicitly authorizes real-money tests.
5. DuitNow QR requires a verified merchant QR, admin audit and independently verified store payment rail; do not assume screenshot OCR is sufficient to collect money. Verify cancel/refund/pending-review support for manual receipts.
6. Confirm per-product payment rails (HitPay/WhatsApp/DuitNow), store-wide rail matrix, admin toggles, staff/host role boundaries and safe fallbacks. Never send a WhatsApp message automatically in a smoke test.

## External references
- https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/specification/2026-07-28/basic/authorization/index.mdx
- https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/specification/2025-11-25/basic/authorization.mdx
- https://hitpayapp.com/sg/blog/hitpay-sandbox
- https://github.github.com/spec-kit/quickstart
