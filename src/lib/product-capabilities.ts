/**
 * Product capabilities (§6 future-proof seam).
 *
 * Every `product_kind` switch in the codebase asks the same two questions:
 * "does this line need a stock gate?" and "does this order need shipping?".
 * This module answers both from product fields in ONE place, so adding a
 * future kind (digital download, service, entitlement, subscription) is a
 * data + single-resolver change — not a hunt across cart/quote/checkout.
 *
 * TODAY (no migration, no behavior change) capabilities derive from the
 * existing fields:
 *   - product_kind: "physical" | "power_up" (legacy compat, DB is free string)
 *   - preorder: boolean (already a separate column)
 *
 * FUTURE (§6 capability columns, migrate only when a real product needs them):
 *   - fulfillment_type: physical | digital | service | entitlement | none
 *   - billing_model: free | one_time | subscription
 *   - inventory_policy: finite | preorder | unlimited | none
 *   - delivery_method: shipping | download | account_unlock | event_access | none
 *   - payment_policy: external_provider | apple_iap | google_play | none
 *   - native_store_product_id: nullable
 * When those columns exist, extend `resolveProductCapabilities` to prefer
 * them and keep the legacy derivation as fallback. Historical orders and the
 * legacy `power_up` / `physical` kinds keep working unchanged.
 *
 * Required future examples and how they resolve once the columns exist:
 *   physical jersey → finite inventory + shipping
 *   preorder jersey → preorder inventory + shipping
 *   free merchandise → one_time/zero-price + shipping
 *   digital download → unlimited/none inventory + download, no shipping
 *   XP/power-up → today: product_kind="power_up" (unchanged)
 *   ILWIR membership → entitlement + subscription (membership rail, not cart)
 *   session/event fee → entitlement + event_access (session rail, not cart)
 *   free product → zero-price line, capability-driven fulfillment
 */
export type ProductCapabilityInput = {
  product_kind?: string | null;
  preorder?: boolean | null;
  // §6 future columns (optional until migrated):
  fulfillment_type?: string | null;
  billing_model?: string | null;
  inventory_policy?: string | null;
  delivery_method?: string | null;
};

export type ProductCapabilities = {
  /** Kind is recognized by the catalog (unknown kinds are refused, not guessed). */
  supported: boolean;
  /** Line needs stock-gate enforcement (finite sellable units). */
  needsStockGate: boolean;
  /** Order containing this line needs a shipping rate + address. */
  needsShipping: boolean;
  /** Line is visible in the public catalog without membership gating. */
  catalogBypass: boolean;
};

export function resolveProductCapabilities(
  product: ProductCapabilityInput | null | undefined,
): ProductCapabilities {
  // Future columns win when present; legacy derivation is the fallback.
  const fulfillment = product?.fulfillment_type ?? null;
  const inventory = product?.inventory_policy ?? null;
  const delivery = product?.delivery_method ?? null;

  if (fulfillment !== null || inventory !== null || delivery !== null) {
    const needsStockGate = inventory === "finite";
    const needsShipping = delivery === "shipping";
    const catalogBypass = fulfillment === "entitlement";
    // A future-typed row is supported iff it declares a fulfillment type.
    return { supported: fulfillment !== null, needsStockGate, needsShipping, catalogBypass };
  }

  // Legacy derivation — byte-for-byte the current switch semantics:
  // power_up skips stock + shipping and bypasses catalog visibility;
  // preorder skips the stock gate but still ships; null kind keeps the
  // caller's legacy path (cart stock-checks it, quote does not gate it),
  // so supported=false for null and each caller preserves its null branch.
  const kind = product?.product_kind ?? null;
  const preorder = product?.preorder === true;
  return {
    supported: kind === "physical" || kind === "power_up",
    needsStockGate: kind === "physical" && !preorder,
    needsShipping: kind === "physical",
    catalogBypass: kind === "power_up",
  };
}
