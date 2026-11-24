/**
 * Spec 037 financial/domain routing is independent of payment status.
 * This is a read-only classification; it never migrates or re-labels stored
 * orders and it does not decide entitlement fulfillment or provider revenue.
 */
export type OrderBusinessDomain = "store_product" | "competition" | "mixed" | "unclassified";

export function classifyOrderBusinessDomain(input: {
  order_items?: unknown;
  order_entitlements?: unknown;
}): { business_domain: OrderBusinessDomain; entitlement_only: boolean } {
  const itemCount = Array.isArray(input.order_items) ? input.order_items.length : 0;
  const entitlementCount = Array.isArray(input.order_entitlements) ? input.order_entitlements.length : input.order_entitlements && typeof input.order_entitlements === "object" ? 1 : 0;
  const business_domain: OrderBusinessDomain =
    itemCount > 0 && entitlementCount > 0 ? "mixed"
      : itemCount > 0 ? "store_product"
      : entitlementCount > 0 ? "competition"
      : "unclassified";
  return { business_domain, entitlement_only: business_domain === "competition" };
}

/** Mixed competition + merchandise baskets require reviewed line-level
 * fulfillment, never a one-click parcel transition. */
export function requiresCompetitionReview(order: {
  entitlement_only?: boolean | null;
  business_domain?: string | null;
}): boolean {
  return order.entitlement_only === true || order.business_domain === "mixed";
}
