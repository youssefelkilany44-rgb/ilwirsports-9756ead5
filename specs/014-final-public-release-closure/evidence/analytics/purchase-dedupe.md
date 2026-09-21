Task:            T-014-070 / T-014-071
Date:            2026-09-21 (Asia/Kuala_Lumpur)
Repo SHA:        138249988 (impl branch) · base fe319cb6d
Deployed SHA:    fe319cb6d2fb1fecb79c0934e267e4bca3785fb9 (UNCHANGED — no publish)
Evidence class:  SOURCE + TESTED_LOCAL
Verdict:         CODE_READY · migration NOT applied · PROVIDER half BLOCKED

# T-014-070 — moving purchase dedupe off the browser

## The defect, quoted

```ts
const purchaseKeys = new Set<string>();
const PURCHASE_STORAGE_PREFIX = "ilwir.commerce.purchase.";

function purchaseWasSeen(transactionId: string): boolean {
  if (purchaseKeys.has(transactionId)) return true;
  return Boolean(sessionStorage.getItem(PURCHASE_STORAGE_PREFIX + transactionId));
}

export function trackPurchase(input) {
  if (... || getAdsConsent() !== "granted") return;
  if (!normalizePayload(input) || purchaseWasSeen(input.transaction_id)) return;
  if (dispatchCommerceEvent("purchase", "Purchase", input)) markPurchase(input.transaction_id);
}
```

A **money event** deduplicated by an in-memory `Set` and `sessionStorage`. Clear
storage, open a second tab, a second browser or a second device and the same
order is emitted again. GA4 then counts the revenue twice, and no amount of
client-side cleverness fixes that — the buyer's browser is not an authority.

## The fix: two lines, one authoritative

1. **Cheap first line (kept).** The in-memory Set + sessionStorage guard stays.
   It stops a double-render before any network round trip. The task says to keep
   it, and it is genuinely useful.
2. **Authoritative second line (new).** `claim_purchase_emission(order_id)`
   returns whether *this* caller won. Only the winner dispatches.

## The migration (written, NOT applied — owner-gated)

`supabase/migrations/20260921093000_purchase_emission_claim.sql`

- Partial unique index on `analytics_events (name, props->>'transaction_id')`
  `WHERE name = 'purchase_emitted'` — this is what makes a claim meaningful, and
  it leaves ordinary analytics rows (no transaction id) untouched.
- `claim_purchase_emission(_order_id uuid)` → `{claimed, reason}`.
  - Refuses an order that is not actually paid (`not_paid`), reading the same
    status authority the receipt page already renders from.
  - `ON CONFLICT DO NOTHING` + `ROW_COUNT` → the INSERT either wins or loses,
    never both. Safe under real concurrency.
  - **`service_role` only.** `anon` and `authenticated` are explicitly revoked.
    A browser must never be able to suppress a real purchase, and must never be
    able to claim one that is not paid.
- Forward-only; rollback documented in the header.

## Failure behaviour, stated deliberately

`claimPurchaseEmission` fails **open** (`claimed: true`) when the RPC is missing
or errors. That is a considered choice: this migration is not applied yet, so a
fail-closed default would silently **drop every purchase** from measurement in
production the moment this code shipped. Failing open degrades to exactly the
pre-014 behaviour — the client guard alone — which is the known-safe state.

## Tests — 9/9, including the task's own negative control

The task names the exact case the old implementation fails: *"Clear
sessionStorage, reload, and confirm NO second purchase."*

```
✓ dispatches once when the server claim is won
✓ NEGATIVE CONTROL: a lost server claim emits NOTHING
✓ NEGATIVE CONTROL (the exact old failure): cleared sessionStorage + reload does NOT re-emit
✓ a second tab in the same session does not double-fire
✓ a FAILED claim call never drops a real purchase
✓ with no claimer injected it degrades to the old client-only behaviour
```

The third test performs the real sequence: tab A wins and emits → `sessionStorage.clear()`
→ a fresh module instance (a "second browser" with no local memory) → the server
says no → **zero emissions**.

# T-014-071 — consent is not the measurement switch

## The defect

```ts
if (typeof window === "undefined" || getAdsConsent() !== "granted") return false;
```

One switch governed both *"may we personalise advertising?"* and *"may we record
that a sale happened?"*. A buyer who refused ad consent had their purchase
deleted from measurement. Spec 010 T012 already established the correct
principle for ads — serve non-personalised rather than nothing.

## The fix

`dispatchCommerceEvent` now takes `allowWithoutConsent`, and `trackPurchase`
passes it. The separation is **deliberately narrow**:

| Event | Consent refused | Consent granted |
|---|---|---|
| `purchase` | **GA4 yes** (cookieless) · Meta **no** | GA4 yes · Meta yes |
| all browsing events | no | yes |

Google Consent Mode v2 is what makes this legitimate: with `analytics_storage:
denied` the tag still sends a cookieless ping, so the conversion is counted
without personalising anyone. Meta — the personalised channel — stays gated, and
that is asserted as the negative control.

## Tests

```
✓ ACCEPTANCE: a consent-refused purchase is STILL measured in GA4
✓ NEGATIVE CONTROL: no personalised ad identifier is sent when consent is refused
✓ NEGATIVE CONTROL: non-money events are still fully consent-gated
```

# The superseded contract, updated deliberately

`src/test/commerce-events.test.ts` asserted
`expect(gtag).not.toHaveBeenCalled()` for **purchase** under denied consent. That
was pinning the contract T-014-071 exists to reverse. Split into two tests: the
browsing half keeps the old assertion (still true), and the purchase half is
renamed `T-014-071 SUPERSEDES THE OLD CONTRACT` with the reversal explained in
the file. Not deleted, not silently flipped.

Combined commerce suite: **16/16**.

# NOT DONE / BLOCKED

- **Migration NOT applied.** Owner-gated. The feature works without it (fail-open),
  but the server authority only exists once it is applied.
- **GA4 DebugView (`PROVIDER_VERIFIED`) is NOT DONE.** The task's positive proof
  is "reload `checkout.success` and assert one event" in DebugView. That needs a
  deployed candidate plus GA4 access. Local tests prove the *logic*; they are not
  provider proof and are not claimed as such.
- **T-014-072** (all eleven GA4 events end to end) remains open.
