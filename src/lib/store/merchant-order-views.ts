import { merchantOrderPresentationKind } from "@/lib/store/merchant-order-presentation";
import type { OrderFamily } from "@/lib/store/order-family";

/**
 * Spec 037 A16. Pure refinements shared by the server-wide complete-set
 * query and the client saved-view preference parser.
 * NEVER derive money, fulfilment permission or a competition entitlement here:
 * business_domain and payment_mode are supplied by the authenticated backend.
 */
export const MERCHANT_ORDER_CATEGORIES = ["all", "store_product", "competition", "mixed", "unclassified", "free_claim", "review"] as const;
export type MerchantOrderCategory = (typeof MERCHANT_ORDER_CATEGORIES)[number];
// Additional read-only MCP facets. Keep the legacy Admin saved-view/API enum intact.
export const MCP_MERCHANT_ORDER_CATEGORIES = [...MERCHANT_ORDER_CATEGORIES, "paid_product", "flex_league", "team_league", "membership"] as const;
export type MerchantOrderReadCategory = (typeof MCP_MERCHANT_ORDER_CATEGORIES)[number];
export function isMerchantOrderFamilyCategory(category: MerchantOrderCategory): category is "free_claim" | "review" {
  return category === "free_claim" || category === "review";
}
export type MerchantOrderPaymentMode = "all" | "live" | "sandbox" | "free" | "unknown";
export type MerchantOrderAction = "all" | "payment_review" | "refund_review" | "parcel_review";

export interface MerchantOrderRow {
  business_domain?: string | null;
  order_family?: OrderFamily | null;
  payment_mode?: string | null;
  total_cents?: number | null;
  status?: string | null;
  commerce_quote?: unknown;
  order_items?: { id?: string; variant_id?: string | null; product_kind?: string | null }[] | null;
  order_entitlements?: { id?: string; kind?: string | null; state?: string | null }[] | null;
}

export interface MerchantOrderFilters {
  category: MerchantOrderCategory;
  paymentMode: MerchantOrderPaymentMode;
  action: MerchantOrderAction;
}

export interface SavedMerchantOrderView extends MerchantOrderFilters {
  id: string;
  name: string;
  status: string;
  /** Optional Malaysia-calendar range. Search text is never persisted. */
  fromDate?: string;
  throughDate?: string;
}

const CATEGORY_OPTIONS: readonly MerchantOrderCategory[] = MERCHANT_ORDER_CATEGORIES;
const MODE_OPTIONS: MerchantOrderPaymentMode[] = ["all", "live", "sandbox", "free", "unknown"];
const ACTION_OPTIONS: MerchantOrderAction[] = [
  "all",
  "payment_review",
  "refund_review",
  "parcel_review",
];

export const EMPTY_MERCHANT_ORDER_FILTERS: MerchantOrderFilters = {
  category: "all",
  paymentMode: "all",
  action: "all",
};

export function applyMerchantOrderFilters<T extends MerchantOrderRow>(
  rows: readonly T[],
  filters: Omit<MerchantOrderFilters, "category"> & { category: MerchantOrderReadCategory },
): T[] {
  return rows.filter((row) => {
    const domain = row.business_domain ?? "unclassified";
    // Only exact recorded canonical modes are known; never infer live money.
    const mode = row.payment_mode === "live" || row.payment_mode === "sandbox" || row.payment_mode === "free" ? row.payment_mode : "unknown";
    const status = String(row.status ?? "");
    if (filters.category !== "all") {
      if (filters.category === "paid_product") {
        // Positive product order value, NOT verified capture.
        if (row.order_family !== "product_order" || !Number.isSafeInteger(row.total_cents) || (row.total_cents ?? 0) <= 0) return false;
      } else if (filters.category === "membership" || filters.category === "flex_league" || filters.category === "team_league" || isMerchantOrderFamilyCategory(filters.category)) {
        if (row.order_family !== filters.category) return false;
      } else if (domain !== filters.category) return false;
    }
    if (filters.paymentMode !== "all" && mode !== filters.paymentMode) return false;
    if (filters.action === "payment_review" && status !== "pending_review") return false;
    if (filters.action === "refund_review" && status !== "refund_requested") return false;
    if (
      filters.action === "parcel_review" &&
      !(
        domain === "store_product" &&
        merchantOrderPresentationKind(row) === "physical" &&
        ["paid", "packed", "shipped"].includes(status)
      )
    )
      return false;
    return true;
  });
}

/** Saved view preferences only: no order rows, customers, search text or financial data. */
export function parseSavedMerchantOrderViews(json: string | null): SavedMerchantOrderView[] {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 10).filter((entry): entry is SavedMerchantOrderView => {
      if (!entry || typeof entry !== "object") return false;
      const row = entry as Record<string, unknown>;
      return (
        typeof row.id === "string" &&
        row.id.length <= 80 &&
        typeof row.name === "string" &&
        row.name.trim().length > 0 &&
        row.name.length <= 40 &&
        typeof row.status === "string" &&
        row.status.length <= 40 &&
        CATEGORY_OPTIONS.includes(row.category as MerchantOrderCategory) &&
        MODE_OPTIONS.includes(row.paymentMode as MerchantOrderPaymentMode) &&
        ACTION_OPTIONS.includes(row.action as MerchantOrderAction) &&
        (row.fromDate === undefined ||
          (typeof row.fromDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.fromDate))) &&
        (row.throughDate === undefined ||
          (typeof row.throughDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.throughDate))) &&
        (row.fromDate === undefined ||
          row.throughDate === undefined ||
          row.fromDate <= row.throughDate)
      );
    });
  } catch {
    return [];
  }
}
