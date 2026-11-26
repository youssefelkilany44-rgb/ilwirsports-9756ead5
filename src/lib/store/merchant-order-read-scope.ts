import { normalizeMerchantOrderEntitlements, type MerchantOrderCandidate } from "./merchant-order-page";
import type { MerchantOrderReadCategory } from "./merchant-order-views";

export type MerchantOrderReadScope = "all" | "store";
export class MerchantOrderScopeError extends Error {
  readonly code = "forbidden";
  readonly status = 403;
  constructor() { super("Order category is outside the authorized store scope."); }
}

/** Role evidence must be supplied by the independently verified server staff authority. */
export function merchantOrderReadScope(roles: readonly string[], category: MerchantOrderReadCategory): MerchantOrderReadScope {
  if (roles.includes("admin") || roles.includes("super_admin")) return "all";
  if (!roles.includes("store_manager")) throw new MerchantOrderScopeError();
  if (!["all", "store_product", "paid_product", "free_claim", "review"].includes(category))
    throw new MerchantOrderScopeError();
  return "store";
}

/** Store-only rows must have positive product-line evidence and an explicitly empty non-store entitlement relation.
 * A product-source reconciliation row remains visible; missing relations, mixed orders and unrelated orders do not. */
export function merchantOrderInScope(row: MerchantOrderCandidate, scope: MerchantOrderReadScope): boolean {
  if (scope === "all") return true;
  const entitlements = normalizeMerchantOrderEntitlements(row.order_entitlements);
  return Array.isArray(row.order_items) && row.order_items.length > 0 &&
    Array.isArray(entitlements) && entitlements.length === 0 && Array.isArray(row.free_claims);
}
