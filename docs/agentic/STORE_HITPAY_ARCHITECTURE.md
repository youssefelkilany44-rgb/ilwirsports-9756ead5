# Store and HitPay architecture — the map, the rules, and the seams

Written 2026-10-29 for spec 026 (owner request: *"ask system architecture so we don't have like a
spaghetti architecture… everything is logic, everything is connected, everything aware"*).

This is not a description of intent. Every claim below was measured against the tree at commit
`ee7e0dbc1` and can be re-checked with the commands in **Verify it yourself**.

---

## 1. The shape in one paragraph

A store request always travels the same five layers and never skips one:

```
route (src/routes/*.tsx)            what the browser renders
  → server function (src/lib/*.functions.ts)   the only client-callable boundary
    → domain module (src/lib/*.ts, *.server.ts)  the rule lives here, once
      → data (Supabase RPC or table, service role)  atomicity and RLS
        → provider (HitPay)              money, and only money
```

`.functions.ts` files are client-reachable; `.server.ts` files never are. A rule that must not be
bypassed lives below `.functions.ts`, which is why the same rule holds for the browser, the admin
console and the MCP tools.

---

## 2. The money path, in order

| # | Step | File | What it decides |
|---|---|---|---|
| 1 | Cart | `src/lib/cart.functions.ts:52` | What is in the basket. Never prices it. |
| 2 | Quote | `src/lib/commerce-quote.ts:157` `calculateCommerceQuote` | Price, discount, shipping, tax — pure, no I/O. |
| 3 | Quote persistence | `src/lib/commerce-quote.server.ts:98` `resolveCommerceQuote`, `:316` `persistCommerceQuote` | Re-reads live prices and stamps `hashCommerceQuote` (`commerce-quote.ts:286`). The client cannot submit a price. |
| 4 | Payability | `src/lib/commerce-payment.server.ts:5` `requirePayableQuote` | Refuses an expired reservation or a hash mismatch before any provider call. |
| 5 | Provider start | `src/lib/commerce-payment.server.ts:37` `startQuotedStorePayment` | Creates the HitPay payment request in the mode `hitpay-mode.ts` resolves. |
| 6 | Webhook | `src/routes/api.public.webhooks.hitpay.ts` | Verifies the salt, then applies the event. |
| 7 | Paid transition | `src/lib/order-paid-transition.ts:46` | Compare-and-set on status, so two webhooks cannot both mark paid. |
| 8 | Delivery | `src/lib/store-paid-delivery.server.ts:44` `resolvePaidOrder`, `:161` `dispatchStorePaidDeliveries` | Physical fulfilment, digital entitlement, XP — each idempotent on the order id. |
| 9 | Refund | `src/lib/refund/refund-order.ts:89` `executeRefundOrder` via adapters | `hitpay-online.ts` or `manual-duitnow.ts`; the adapter is chosen by `resolveOrderRefundMode` (`:21`), never by the caller. |

**Rules that hold across the path**

- **Mode is never mixed.** `hitpay-mode.ts` is the single resolver (imported by 18 non-test
  files). A sandbox order can only be refunded in sandbox. Live stays off until the owner
  authorises it.
- **Money is integer cents.** No float arithmetic in the quote.
- **The provider is never trusted for the amount.** The webhook re-reads the order and compares.
- **Nothing is delivered on a "processing" status.** Only a confirmed paid transition releases
  entitlement (`store-paid-delivery.server.ts`).
- **A refund is never assumed.** `executeRefundOrder` reports `UNVERIFIED`/`processing` as exactly
  that; the UI and MCP both surface it as not-confirmed.

---

## 3. The authority path — two protocols, two different jobs

There are two confirm mechanisms. They are **not** duplicates; conflating them is what made the
store feel inconsistent before this pass.

| | Plan hash | Confirm token |
|---|---|---|
| Module | `src/lib/store/mutation-protocol.server.ts` | `src/lib/mcp/tools/_confirm-token.ts` |
| Binds | *the data you previewed* | *the human who previewed it* |
| Failure code | `stale_preview` | `confirm_token_invalid` / `_stale` / `_expired` / `_used` |
| Replay | idempotency key → `already_applied` | nonce table `mcp_confirm_token_uses` (single use) |
| Used by | product mutations in `product-authority.server.ts` | 28 staff/admin tools |

**When to use which.** If the danger is *the row changed under you* (price, variants, publish
readiness, a bulk plan over 50 products), use the plan hash. If the danger is *a second person or a
second call re-using your approval* (refund, publish, article status, role change), use the confirm
token. A refund uses **both**: the token proves the same admin approved the same amount
(`store-order-ops.server.ts:329`), the idempotency key proves the same refund is not sent twice.

`canonicalJson` in `mutation-protocol.server.ts` is the single serialiser for every preview hash.
It was duplicated inside `product-authority.server.ts` until this pass; two serialisers meant two
hashes for the same state, which is how a stale preview gets accepted.

---

## 4. The read path

```
store_products (+ children)  →  store-public-catalogue.server.ts:110 readPublicProductRows
                             →  store-public-catalogue-eligibility.ts  (what may be shown)
                             →  store-feed.server.ts                   (channel feed)
                             →  product-jsonld.ts                      (structured data)
                             →  ProductDetail.tsx / Storefront.tsx
```

Public reads go through the **anon** client and RLS, never the service role. The eligibility rule
(`store-public-catalogue-eligibility.ts`) is applied in one place so the PDP, the feed and JSON-LD
cannot disagree about whether a product is visible.

---

## 5. Measured shape

```
store/payment/catalog modules:  366
internal import edges:          524
import cycles:                    0
```

Zero cycles is the property that keeps this from being spaghetti: there is no module that needs to
know what imports it. The five most-imported modules are the intended hubs, not accidents:

| Non-test files importing it | Module | Why it is a hub |
|---|---|---|
| 27 | `src/components/admin/StoreAdminSurfaceState.tsx` | One loading/empty/restricted/failed surface for every admin screen |
| 18 | `src/lib/hitpay-mode.ts` | The single mode resolver |
| 14 | `src/lib/store-admin.functions.ts` | The admin store boundary |
| 13 | `src/lib/product-personalization.ts` | Personalisation rules shared by PDP, cart and quote |
| 12 | `src/lib/mcp/tools/_safe-store-error.ts` | One error shape for every store MCP tool |

---

## 6. Where the seams are thin (honest list)

These are large files, not automatically wrong, but they are where a change is most likely to
break something unrelated. Listed so the next person knows before editing.

| Lines | File | Risk |
|---|---|---|
| 3119 | `src/components/store/ProductDetail.tsx` | PDP renders every product kind in one component |
| 2506 | `src/routes/api.public.webhooks.hitpay.ts` | Order, membership and session payment events share one handler |
| 2145 | `src/routes/sessions_.$sessionId.payments.tsx` | Session payment console |
| 2013 | `src/routes/admin.store.products/-product-dialog.tsx` | The product editor |
| 1764 | `src/lib/payments-flow.functions.ts` | Client-callable payment flow surface |
| 1614 | `src/components/store/Checkout.tsx` | Checkout state machine |
| 1204 | `src/lib/store/product-authority.server.ts` | Every product mutation decision |

None of these were split in this pass. Splitting the webhook handler or the product editor without
a dedicated regression run would be a bigger risk than the size itself.

---

## 7. Removed in this pass

`src/lib/mcp/tools/_store-publish-confirm.ts` — a second, older publish-token implementation. It
had unit tests but **zero production importers**: publish moved to `_confirm-token.ts`, which binds
the actor and tool as well and spends a nonce. Keeping it meant two token formats and a test suite
that proved the wrong one worked. Deleted, and its five properties (round-trip, expiry, stale
fingerprint, cross-target replay, fail-closed without a key) now run against the live module in
`src/test/015-mcp-store-tools.test.ts`.

---

## 8. Verify it yourself

```bash
# module count, edges, cycles, hubs
node scripts/store-architecture-graph.mjs

# the two protocols and who uses them
grep -rln "_confirm-token" src/lib/mcp/tools --include=*.ts | grep -v _confirm-token.ts | wc -l  # 28
grep -rln "mutation-protocol.server" src/lib --include=*.ts | grep -v src/test # 2

# no dead token helper
grep -rn "_store-publish-confirm" src/lib src/routes src/components || echo "none"

# the money path tests
node node_modules/vitest/vitest.mjs run \
  src/test/022-w4-store-refund-replay.test.ts \
  src/test/022-s-refund-ceiling.pglite.test.ts \
  src/test/015-quote-robustness.test.ts
```

`scripts/store-architecture-graph.mjs` is a one-off analysis script kept in the tree so the numbers above
can be reproduced; it is not part of any build.
