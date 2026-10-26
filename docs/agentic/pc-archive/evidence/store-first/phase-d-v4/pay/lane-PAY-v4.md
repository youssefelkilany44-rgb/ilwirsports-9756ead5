# Lane PAY — Phase D v4 (§7 Webhooks & Payments) — lane-PAY-v4

- **Target:** https://ilwirsports.app · **Live build:** `a809e5c745ee7916d994d8192f22c66374d08f0d` (origin/main tip)
- **QA accounts:** qa-admin@ilwirsports.app, qa-member@ilwirsports.app (never printed)
- **DB:** Lovable MCP project 30f83fcd…, SELECT only
- **Date:** 2026-10-08 MYT run window · **Raw evidence:** `evidence/store-first/phase-d-v4/pay/` (+ screenshots copied from `lane-L4/`)
- **Findings filed:** D-115 (P0), D-116 (P0), D-117 (P3)

---

## DID

1. Verified commit `aadff6565` (D-053 fix) against the live lineage and the live source of `src/lib/refund/adapters/hitpay-online.ts`.
2. Read the live handler `src/routes/api.public.webhooks.hitpay.ts`, `src/lib/hitpay-mode.ts`, `src/lib/refund/refund-order.ts`, `src/lib/commerce-payment.server.ts`, `src/components/store/Checkout.tsx` at `a809e5c`.
3. Ran §7.1 / §7.2 / §7.4 SQL (SELECT + LIMIT) against `webhook_events`, `orders`, `payments`, `refund_requests`.
4. Live probes: `/admin/payments-health` (QA-Admin, twice), full member checkout to the "Pay securely" step, refund attempt on order `7a897884…` via Admin → Orders → Refund, synthetic webhook negative control.
5. Verified §7.3 cross-environment guards in code/tests only. **No mode was flipped; no key/salt value was read or printed.**

## EVIDENCE

### §7.1 — Form-hmac payment-request webhooks, 7 days: **21/21 = 100% valid ✅ PASS (with caveat)**

`select signature_valid, http_status, count(*) … where provider='hitpay' and created_at > now()-interval '7 days'`:
| Population | n | Result |
|---|---|---|
| 200 + signature_valid=true | **469** | = 443 audit-mirrors + **21 form-hmac deliveries (payload has `hmac`)** + 5 null-payload |
| 401 + signature_valid=false | **413** | all "Invalid signature" rejections |
| **Form-hmac deliveries (payload ? 'hmac')** | **21** | **all signature_valid=true / 200 — 100% valid** (last success 2026-10-06 12:22) |

Failure classification:
- **189** failures explicitly marked `, header delivery — set HITPAY_<MODE>_WEBHOOK_SALT…` (Oct 7; "tried 1–2 salts") → dashboard-signed deliveries.
- **224** legacy failures (Oct 2–6 08:41, older build, redacted payloads `{unverified_body_length, sha256}`, no suffix) — **cannot be form/header-classified from data**; same era had form-hmac succeeding and the known OI-1 dashboard-salt mismatch.
- Audit mirrors: **310 "order unknown"** (no reference_number → **provably NOT payment-request/form deliveries**) + 103 with order refs.
- **No form-hmac failure is provable**; every classifiable failure is a header delivery. Caveat recorded: 224 legacy rows unclassifiable (pre-suffix build).

### §7.2 — Header-signed dashboard deliveries (last 2 h): **BLOCKED (owner)** — salt vars ABSENT, not mismatched

1. Pre-check: last-2h rows = **0** (2026-10-08 08:15 UTC).
2. `/admin/payments-health` (QA-Admin, 08:17 & 08:37 UTC): **MODE SANDBOX · API KEY Configured · WEBHOOK SALT **Absent** · Rail Degraded · Checkout Posture "Fails Closed (Protected)"** (`step0-payments-health.png`). On 2026-10-07 the same card said Salt Configured/Accepting → regression on the new deployment.
3. Traffic generation attempts:
   - **Payment:** full member checkout → PAY step → clicked "Pay securely" → fail-closed toast: **"HitPay is in sandbox mode but has no HITPAY_SANDBOX_SALT or HITPAY_SALT configured. Checkout stopped before creating a payment request…"** (probe4, `v4f-after-pay.png`, `checkout-probe4-result.json`). Note the missing-list names **only the salts** → the API key IS present. No payment request was created; no provider traffic possible.
   - **Refund:** Admin → Orders → Refund on `7a897884…` → **UNVERIFIED**, error **"Cannot refund via hitpay-online: no sandbox HitPay API key is configured…"** (refund_requests `cb102ef9…`). The refund never reached HitPay → no provider traffic. (Same error as STORE's B7 row `3f848daa…` on `26ba7c6d…`, 08:05.)
   - **Synthetic negative control:** POST /api/public/webhooks/hitpay (form, dummy ref) → **HTTP 500 "Not configured"**; row `93997558…` error = `no HitPay salt configured (HITPAY_SALT / HITPAY_SANDBOX_SALT / HITPAY_LIVE_SALT)`.
4. Verdict: with **zero** salts, any incoming delivery is answered 500 and logged "no salt configured" — the "Invalid signature (tried N salt…)" path cannot even execute. **No invalid-sig rows can appear; no fingerprints exist to attach** (zero candidates; historical rows predate the fingerprint feature). **BLOCKED (owner): restore `HITPAY_SANDBOX_SALT` and `HITPAY_SANDBOX_WEBHOOK_SALT` (comma-separated per endpoint) and redeploy.**

### D-053 verification (aadff6565)
- `aadff6565` **IS an ancestor of live build `a809e5c`** (git merge-base). Live source contains the wrapper `f.call(globalThis, input, init)` — **fix landed**.
- Runtime: no "Illegal invocation" in any post-fix attempt (08:05, 08:39) — both fail **earlier**, at the credential gate (D-115). End-to-end provider call still unexercised.
- **STORE B7 (`26ba7c6d`) = FAILED, NOT a D-053 regression**: refund_requests `3f848daa…` = UNVERIFIED + D-115 error. Exact serverFn error captured in `response_payload`.

### §7.3 — Cross-environment callback: **code/tests verified only, no mode flipped**
- Live handler: `orderPaymentMode(order.payment_mode)` × `deliveryModeFromSalt(verifiedWith)` → `webhook_mode_mismatch` → acknowledged for reconciliation, never fulfilled (handler lines 489–490, 1602–1619, 1675+).
- Tests present: `wave2-money-monotonic-mode.test.ts`, `webhook-late-payment-closed-order.test.ts`.
- Refund: mode resolved from the ORDER row (`resolveOrderRefundMode`), adapter host+credential bound to that mode; `getRefundAdapter` fails closed without a mode.

### §7.4 — `payment_mode` last 7 days: **sandbox only ✅ PASS**
`select payment_mode, count(*) from orders where created_at > now()-interval '7 days' group by 1 limit 5;` → **`sandbox` = 42; no `live` rows.**

### Findings (my ID range)
- **D-115 (P0) — Refund blocked by credential coupling; misleading error.** `resolveHitpayCredentials()` (live `src/lib/hitpay-mode.ts`) returns `apiKey: ""` whenever **either** key or salt is missing. The refund adapter consumes `.apiKey`, so a **missing webhook salt blanks a present API key** → refund fails with "no sandbox HitPay API key is configured" although the key IS configured (health card + checkout toast prove it) and the refund does not need the salt. Evidence: refund_requests `3f848daa…` (B7) and `cb102ef9…` (mine); code at `hitpay-mode.ts` missing-branch + `hitpay-online.ts:53`. Fix: resolve the refund key independently of the salt (or return the found key alongside `ok:false`).
- **D-116 (P0) — All webhook/API salt vars absent in the live runtime.** `HITPAY_SANDBOX_SALT`/`HITPAY_SALT`/`HITPAY_SANDBOX_WEBHOOK_SALT`/`HITPAY_WEBHOOK_SALT` all unset (health card Absent; checkout toast; synthetic 500 row `93997558…`). Consequences: (a) every webhook delivery gets 500 "Not configured" → no order can ever be fulfilled by webhook; (b) store+membership checkout fail closed → no payments can be created; (c) refunds blocked via D-115. Was Configured on 2026-10-07 → lost in the a809e5c deployment.
- **D-117 (P3) — Misleading pending-order copy.** Member /orders shows "Payment is being confirmed by your bank. Do not pay twice…" for order `4cd04cf1…` although **no payment was ever started** (no `payments` row; checkout blocked). Could alarm shoppers into avoiding a legitimate retry. Evidence: `v4d-orders.png` + payments query.

### Residue (sandbox only, will expire)
QA-member probe orders `4cd04cf1` (abandoned), `2724f2d4` (pending), `e8f91632` (pending) — created during traffic attempts; **no payments rows**; reservations auto-release. `refund_requests` now 4 rows (2 × D-115, 2 × v3-era Illegal-invocation).

## FAILED
- **B7 refund (`26ba7c6d`) — FAILED (UNVERIFIED, D-115).** GO/NO-GO input "B7 refund PASS" **NOT met**.
- Refund on `7a897884` — FAILED, same D-115 gate.
- §7.2 — cannot pass: header deliveries 100% rejected (413/413, 7d) and currently 500'd (no salt).

## BLOCKED
- **§7.2 (owner):** salt vars absent → no traffic can be generated (payments fail closed; refunds gated) and no delivery can be verified. Restore `HITPAY_SANDBOX_SALT` + `HITPAY_SANDBOX_WEBHOOK_SALT` (comma-separated per endpoint), redeploy, then re-run.
- **Refund end-to-end (dev/owner):** blocked by D-115 until the key/salt coupling is fixed.

## NOT DONE
- No successful end-to-end refund; no fresh HitPay delivery observed (both impossible in the current environment state).
- 224 legacy (Oct 2–6) invalid-signature rows could not be form/header-classified (pre-suffix build, redacted payloads) — caveat recorded.

## NEXT
1. **Owner (P0):** set the salt vars, redeploy; then re-check `/admin/payments-health` = Rail Ready.
2. Re-run after restore: refund of a paid sandbox order (expect provider_ref + `refunded`), one fresh store payment → observe form-hmac 200 + header deliveries + fingerprints; re-run §7.1/§7.2.
3. **Dev (P0):** decouple refund apiKey resolution from salt presence (D-115); correct the misleading error text.
4. Optional: reclassify or expire the 224 legacy failure rows once fresh traffic exists.

## SKILLS TABLE
| Skill | Loaded | Applied to |
|---|---|---|
| `hitpay` | ✅ | refund endpoint semantics, hmac vs header signature models, sandbox host/key pairing |
| `engineering-payments-billing-engineer` | ✅ | credential-resolution failure analysis, fail-closed state machine reasoning, idempotency ledger, UNVERIFIED semantics |

## Self-score: **8 / 10**
- Both §7 blockers root-caused to exact code/lines with live captured evidence (toast, health card, 500 probe, DB rows) and the D-053 fix verified in lineage; §7.1/§7.4 answered. Not 10 because no positive traffic/refund success could be produced (environment-blocked) and 224 legacy rows remain unclassifiable.
