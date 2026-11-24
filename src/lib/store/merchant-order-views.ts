import type { OrderFamily } from "@/lib/store/order-family";
import { merchantOrderPresentationKind } from "@/lib/store/merchant-order-presentation";

/**
 * Spec 037 A16. Pure refinements shared by the server-wide complete-set
 * query and the client saved-view preference parser.
 * NEVER derive money, fulfilment permission or a competition entitlement here:
 * business_domain and payment_mode are supplied by the authenticated backend.
 */
export type MerchantOrderCategory =
  | "all"
  | "store_product"
  | "competition"
  | "mixed"
  | "unclassified"
  | "paid_product"
  | "free_claim"
  | "flex_league"
  | "team_league"
  | "membership"
  | "review";
export type MerchantOrderPaymentMode = "all" | "live" | "sandbox" | "free" | "unknown";
export type MerchantOrderAction = "all" | "payment_review" | "refund_review" | "parcel_review";

export interface MerchantOrderRow {
  business_domain?: string | null;
  order_family?: OrderFamily;
  total_cents?: number | null;
  payment_mode?: string | null;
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

const CATEGORY_OPTIONS: MerchantOrderCategory[] = [
  "all",
  "store_product",
  "competition",
  "mixed",
  "unclassified",
  "paid_product", "free_claim", "flex_league", "team_league", "membership", "review",
];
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
  filters: MerchantOrderFilters,
): T[] {
  return rows.filter((row) => {
    const domain = row.business_domain ?? "unclassified";
    const recordedMode=String(row.payment_mode??"").trim().toLowerCase();
    const mode=["sandbox","live","free"].includes(recordedMode)?recordedMode:"unknown";
    const status = String(row.status ?? "");
    const family = row.order_family;
    const category = filters.category;
    if (category === "store_product") {
      if (family ? !["product_order","free_claim"].includes(family) : domain !== "store_product") return false;
    } else if (category === "paid_product") {
      if (family !== "product_order" || !(typeof row.total_cents === "number" && row.total_cents > 0)) return false;
    } else if (category === "review") {
      if (family !== "mixed" && family !== "review") return false;
    } else if (["free_claim","flex_league","team_league","membership"].includes(category)) {
      if (family !== category) return false;
    } else if (category !== "all" && domain !== category) return false;
    if (filters.paymentMode !== "all" && mode !== filters.paymentMode) return false;
    if (filters.action === "payment_review" && status !== "pending_review") return false;
    if (filters.action === "refund_review" && status !== "refund_requested") return false;
    if (
      filters.action === "parcel_review" &&
      !(
        domain === "store_product" && (!family || family === "product_order" || family === "free_claim") &&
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
