# R99 — Owner's three browser annotations / 2026-11-28

Original annotated screenshots (received in ChatGPT): 1 kit price, 2 PDP payment methods banner, 3 merchant payment controls. Scope: original Spec028 with amendments A1/A2 and Spec038 staged commerce modules; no real-money activation.

## A — Verify-first: repo, live read-only database, and browser

**R028-62 / price:** On `/product/ilwir-obsidian-energy` the owner captured the exact text `We couldn't confirm the kit price. Retry`. The signed-out PDP/browser showed a product and completed an anonymous quote without reproducing the failure; the owner was signed into the admin app. The production catalog has an active published physical preorder with three kit packages (Signal MYR 35, Match MYR 75, Complete MYR 110), 30 size/package variants with zero on-hand stock, `requires_package=true` and a valid input schema. Preorders are not stock-gated; never rewrite inventory to conceal an account quote failure.

The **verified signed-in schema defect**: `readWelcomeEligibility` queries `public.commerce_welcome_blocking_orders_v1`, absent from production `information_schema`; `readFreeRewardQuote` invokes `public.commerce_free_reward_quote_v1`, also absent. Their defining Spec038 migrations `20261127100300`–`20261127100900` are present in Git but **none are in production's migration ledger**. Production also has no `commerce_free_reward_grants` table. Current signed-in quote attempts those objects unconditionally, so they fail; the original Spec028 pre-038 code used account-owned `orders` history and `commerce_welcome_claims`, both live.

**R028-63 / PDP status:** R98 mobile successfully made the checkout pause visible at 375/390/430/768/1280, but owner wants truthful per-product choices, *not a large pause banner*. Product `payment_rails` flags are true for HitPay/WhatsApp/DuitNow. Global payment authority: `mode=sandbox`, all three `enabled=true`, all three `configured=false`, all `ready=false`, and `accepting_new_payments=false`. It is NOT truthful to call the unready methods accepted; show **saved and globally allowed product choices** with a note that checkout revalidates separately.

**R028-64 / admin:** `ProductRailControls` provides an audited, preview→confirm per-product preference edit and subscribes to `products`/ `public_payment_methods` publication, but had no mode label, presented a repeated 'customer payments paused' status for each rail, and only polled at 60s if the socket dropped.

## B — Narrow source repairs

1. `welcome-eligibility.server.ts` uses Spec028's original, conservative orders-status rule **only** for an identifiable missing 038 view (42P01/PGRST205), retaining account-owned welcome-claim checks and refusing all other DB errors. This can withhold an early discount for an account with an old free claim until 038 installs; it cannot grant an unverified discount. The complete 038 migration still requires separate audited cutover.
2. `free-reward-quote.server.ts` accepts `{status:none, amount_cents:0}` on missing reward function **only after** verifying that this account has no grant (table absent or count zero). Any partial installation, grant, unauthorized/unknown error stays a hard refusal. Once RPC exists, use original strict reward response.
3. `payment-rails.server.ts` returns informational `selected_rails` as the server-computed intersection of product saved flags and global enabled/store domain switches, separate from strict `rails` authorization. **Checkout and assertCheckoutRailAllowed continue to use only `rails`; never allow selected_rails to initiate payment.**
4. `ProductPaymentChips` shows the merchant's chosen method chips and a small truthful distinction when checkout authorization is unavailable; no 'Checkout temporarily paused' page banner. Existing 2 mobile/desktop instances use same authoritative query and never advertise a stale result while refetching.
5. `ProductRailControls` shows the server-confirmed Sandbox/Live mode, cleans up its open-card channel and falls back to 15s polling if disconnected. Existing audited preview→confirm guard remains unchanged.

## C — Gates

- Focused tests: `r99-signed-in-quote-schema-compat`, `commerce-quote-resolver`, `038-free-reward-policy`, `r97-public-product-payment-state`, `028-repair-rails`, `028-repair-product-rails`, `r81-store-query-isolation`, `r98-product-payment-mobile-visibility` — **74/74 passed** in first combined R99 run.
- TypeScript and protected quick prepush guard: pending at time of this checkpoint.
- No new SQL, no production DB writes, no changed payment startup or idempotency, and no Lovable AI chat. Never infer provider readiness from an administrator's saved preferences.

## D — Release gates and owner-only checks

- [ ] Exact `source_integrity.digest` served by `ilwirsports.app/version.json` matches committed R99 source.
- [ ] Anonymous and account (owner) PDP selection and base/benefit quote; verify the red 'couldn't confirm kit price' disappears for authenticated user with correct benefit and entitlement.
- [ ] Mobile 375/390/430 + desktop 1280 show correct selections with no large pause banner and no misleading 'Accepted' when checkout readiness is false.
- [ ] Admin `/admin/store/products` displays current Sandbox/Live from server; save/re-preview, two browsers / Realtime and 15s fallback. Credential-backed role access needed.
- [ ] No real-money charges initiated; public projection still `payment-authority-v2`, all readiness false and `accepting_new_payments=false`. Spec038 migrations are intentionally not auto-applied by this UI repair, require their own independent review.
- [ ] Confirm no new JS/5xx errors; preserve Spec028 performance and auth boundaries.

**NEXT**: TypeScript/guard, PR/merge, Lovable deploy without chatting to its AI, exact live digest, public PDP price/payment checks; document any blocked authenticated-only acceptance instead of claiming success.
