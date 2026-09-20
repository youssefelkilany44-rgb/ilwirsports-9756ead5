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
  // FR-221: named in the module's future-column comment but previously absent.
  payment_policy?: string | null;
};

/** FR-221 — the closed atom sets. An unlisted value is a refusal, not a default. */
export const FULFILLMENT_TYPES = [
  "physical",
  "digital",
  "service",
  "entitlement",
  "bundle",
  "none",
] as const;
export const BILLING_MODELS = ["free", "one_time", "subscription"] as const;
export const INVENTORY_POLICIES = ["finite", "preorder", "unlimited", "none"] as const;
export const DELIVERY_METHODS = [
  "shipping",
  "download",
  "account_unlock",
  "event_access",
  "none",
] as const;
export const PAYMENT_POLICIES = [
  "external_provider",
  "apple_iap",
  "google_play",
  "none",
] as const;

export type ProductCapabilities = {
  /** Kind is recognized by the catalog (unknown kinds are refused, not guessed). */
  supported: boolean;
  /** Line needs stock-gate enforcement (finite sellable units). */
  needsStockGate: boolean;
  /** Order containing this line needs a shipping rate + address. */
  needsShipping: boolean;
  /** Line is visible in the public catalog without membership gating. */
  catalogBypass: boolean;
  /**
   * FR-221/FR-222 — present only when the row declared capability columns.
   * `indeterminate` means a declared atom set was incomplete or contained an
   * unrecognized value; callers must refuse rather than guess.
   */
  billingModel?: (typeof BILLING_MODELS)[number] | "indeterminate";
  paymentPolicy?: (typeof PAYMENT_POLICIES)[number] | "indeterminate";
  deliveryMethod?: (typeof DELIVERY_METHODS)[number] | "indeterminate";
  inventoryPolicy?: (typeof INVENTORY_POLICIES)[number] | "indeterminate";
  fulfillmentType?: (typeof FULFILLMENT_TYPES)[number] | "indeterminate";
  /** True when a declared combination is internally impossible (FR-222). */
  refused?: boolean;
  /** Machine-readable reason when `refused` is true. */
  refusalReason?: string;
};

function member<T extends readonly string[]>(set: T, v: string | null | undefined) {
  return v != null && (set as readonly string[]).includes(v) ? (v as T[number]) : null;
}

export function resolveProductCapabilities(
  product: ProductCapabilityInput | null | undefined,
): ProductCapabilities {
  // Future columns win when present; legacy derivation is the fallback.
  const fulfillment = product?.fulfillment_type ?? null;
  const inventory = product?.inventory_policy ?? null;
  const delivery = product?.delivery_method ?? null;
  const billing = product?.billing_model ?? null;
  const payment = product?.payment_policy ?? null;

  const declaresCapabilities =
    fulfillment !== null || inventory !== null || delivery !== null ||
    billing !== null || payment !== null;

  if (declaresCapabilities) {
    const fType = member(FULFILLMENT_TYPES, fulfillment);
    const bModel = member(BILLING_MODELS, billing);
    const iPolicy = member(INVENTORY_POLICIES, inventory);
    const dMethod = member(DELIVERY_METHODS, delivery);
    const pPolicy = member(PAYMENT_POLICIES, payment);

    // FR-222: an unknown value in a DECLARED atom is an explicit refusal.
    const unknownAtoms: string[] = [];
    if (fulfillment !== null && fType === null) unknownAtoms.push("fulfillment_type");
    if (billing !== null && bModel === null) unknownAtoms.push("billing_model");
    if (inventory !== null && iPolicy === null) unknownAtoms.push("inventory_policy");
    if (delivery !== null && dMethod === null) unknownAtoms.push("delivery_method");
    if (payment !== null && pPolicy === null) unknownAtoms.push("payment_policy");

    // A declared row must state its fulfillment type — otherwise the shape of
    // the line is genuinely unknown and must not be guessed.
    if (fType === null) {
      return {
        supported: false,
        needsStockGate: false,
        needsShipping: false,
        catalogBypass: false,
        billingModel: bModel ?? "indeterminate",
        paymentPolicy: pPolicy ?? "indeterminate",
        deliveryMethod: dMethod ?? "indeterminate",
        inventoryPolicy: iPolicy ?? "indeterminate",
        fulfillmentType: "indeterminate",
        refused: true,
        refusalReason:
          unknownAtoms.length > 0
            ? `unknown_capability_atom:${unknownAtoms.join(",")}`
            : "missing_fulfillment_type",
      };
    }

    if (unknownAtoms.length > 0) {
      return {
        supported: false,
        needsStockGate: false,
        needsShipping: false,
        catalogBypass: false,
        billingModel: bModel ?? "indeterminate",
        paymentPolicy: pPolicy ?? "indeterminate",
        deliveryMethod: dMethod ?? "indeterminate",
        inventoryPolicy: iPolicy ?? "indeterminate",
        fulfillmentType: fType,
        refused: true,
        refusalReason: `unknown_capability_atom:${unknownAtoms.join(",")}`,
      };
    }

    // FR-222 negative control, exactly as named: "A `digital_download` may never
    // resolve `requires_shipping: true`." Entitlements are the same shape — an
    // account unlock cannot ship. Deliberately NOT inventing further policy
    // rules beyond these two: anything else would be architecture the task did
    // not specify.
    const contradictory =
      (fType === "digital" && dMethod === "shipping") ||
      (fType === "entitlement" && dMethod === "shipping");
    if (contradictory) {
      return {
        supported: false,
        needsStockGate: false,
        needsShipping: false,
        catalogBypass: false,
        billingModel: bModel ?? "indeterminate",
        paymentPolicy: pPolicy ?? "indeterminate",
        deliveryMethod: dMethod ?? "indeterminate",
        inventoryPolicy: iPolicy ?? "indeterminate",
        fulfillmentType: fType,
        refused: true,
        refusalReason: "contradictory_capability_combination",
      };
    }

    return {
      // A future-typed row is supported iff it declares a valid fulfillment type.
      supported: true,
      needsStockGate: iPolicy === "finite",
      needsShipping: dMethod === "shipping",
      catalogBypass: fType === "entitlement",
      billingModel: bModel ?? "indeterminate",
      paymentPolicy: pPolicy ?? "indeterminate",
      deliveryMethod: dMethod ?? "indeterminate",
      inventoryPolicy: iPolicy ?? "indeterminate",
      fulfillmentType: fType,
      refused: false,
    };
  }

  // Legacy derivation — byte-for-byte the current switch semantics:
  // power_up skips stock + shipping and bypasses catalog visibility;
  // preorder skips the stock gate but still ships; null kind keeps the
  // caller's legacy path (cart stock-checks it, quote does not gate it),
  // so supported=false for null and each caller preserves its null branch.
  //
  // Returns EXACTLY the original four keys. `refused` is intentionally absent
  // rather than `false`, so a legacy row is indistinguishable from the
  // pre-014 resolver — which is what the task's snapshot requirement means.
  const kind = product?.product_kind ?? null;
  const preorder = product?.preorder === true;
  return {
    supported: kind === "physical" || kind === "power_up",
    needsStockGate: kind === "physical" && !preorder,
    needsShipping: kind === "physical",
    catalogBypass: kind === "power_up",
  };
}
