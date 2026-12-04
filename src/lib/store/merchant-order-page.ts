/**
 * Spec037 A16 — complete-set merchant order faceting and exact pagination.
 * This is a projection only: never infers paid revenue or grants fulfilment.
 * All order candidates must come from a FULL, authorized server read.
 */
import { classifyOrderBusinessDomain } from "@/lib/store/order-business-domain";
import { classifyOrderFamily, classifyPersistedOrderFamily } from "@/lib/store/order-family";
import {
  applyMerchantOrderFilters,
  type MerchantOrderFilters,
  type MerchantOrderReadCategory,
} from "@/lib/store/merchant-order-views";
import { filterOrders } from "@/lib/order-search";
import { ORDER_STATUSES } from "@/lib/order-transitions";
import { compareOrderReadPosition, isOrderReadTimestamp } from "./order-read-timestamp";

export type MerchantOrderSortBy = "recent_activity" | "newest_placed" | "urgent_live_dispatch";

export type MerchantOrderCandidate = {
  id: string;
  created_at: string;
  updated_at?: string | null;
  status: string;
  payment_mode: string | null;
  total_cents?: number | null;
  free_claims?: { id: string; order_id?: string; variant_id?: string }[] | null;
  shipping_name?: string | null;
  guest_email?: string | null;
  shipping_phone?: string | null;
  shipping_city?: string | null;
  order_items?: { id: string; order_id?: string; variant_id?: string | null; quantity?: number; unit_price_cents?: number }[] | null;
  commerce_quote?: unknown;
  payments?: { id: string; provider: string; status: string; created_at: string }[] | null;
  order_entitlements?: { id: string; kind?: string | null }[] | { id: string; kind?: string | null } | null;
};

export type MerchantOrderSelection = Omit<MerchantOrderFilters, "category"> & {
  category: MerchantOrderReadCategory;
  paymentStatus?: string;
  status?: string;
  search?: string;
  sortBy?: MerchantOrderSortBy;
  excludeSandbox?: boolean;
  offset: number;
  limit: number;
};

export function latestOrderPayment<T extends { id: string; created_at: string }>(
  rows: readonly T[] | null | undefined,
): T | null {
  const payments = [...(rows ?? [])];
  if (
    payments.some(
      (row) => !isOrderReadTimestamp(row.created_at) || typeof row.id !== "string" || !row.id,
    )
  ) {
    throw new Error("Payment chronology could not be verified.");
  }
  return payments.sort((a, b) => compareOrderReadPosition(b, a))[0] ?? null;
}

// PostgREST represents a to-one FK as an object or null. Missing/malformed evidence is not absence.
export function normalizeMerchantOrderEntitlements<T extends { id: string }>(value: T[] | T | null | undefined): T[] | undefined {
  if (Array.isArray(value)) return value;
  if (value === null) return [];
  if (value && typeof value === "object" && typeof value.id === "string" && value.id.trim()) return [value];
  return undefined;
}

function selectPage<T extends MerchantOrderCandidate>(
  allCandidates: readonly T[],
  selection: MerchantOrderSelection,
  complete: boolean,
  classifyFamily: (row: MerchantOrderCandidate) => ReturnType<typeof classifyOrderFamily>,
): { ids: string[]; total: number; status_counts: Record<string, number> } {
  // A truncated scan cannot produce a database-wide total or genuine page.
  if (!complete)
    throw new Error(
      "Merchant order query exceeded its safe read limit. Narrow the date or payment filters; no partial total is shown.",
    );
  const byFacet = applyMerchantOrderFilters(
    filterOrders(
      allCandidates
        .filter((row) => !selection.excludeSandbox || (row.payment_mode ?? "").toLowerCase() !== "sandbox")
        .map((row) => {
          const normalized = { ...row, order_entitlements: normalizeMerchantOrderEntitlements(row.order_entitlements) };
          return { ...normalized, ...classifyOrderBusinessDomain(normalized), ...classifyFamily(normalized) };
        }),
      selection.search ?? "",
    ),
    { category: selection.category, paymentMode: selection.paymentMode, action: selection.action },
  ).filter(row => !selection.paymentStatus || latestOrderPayment(row.payments)?.status === selection.paymentStatus);
  // Keep the same status-tab contract as the unfiltered exact-count path, including zeros.
  const status_counts: Record<string, number> = Object.fromEntries([
    ["all", byFacet.length],
    ...ORDER_STATUSES.map((status) => [status, 0]),
  ]);
  for (const row of byFacet) {
    status_counts[row.status] = (status_counts[row.status] ?? 0) + 1;
  }
  const matching = selection.status
    ? byFacet.filter((row) => row.status === selection.status)
    : byFacet;
  // Equal timestamps require a unique, repeatable id tiebreaker.
  const sortBy = selection.sortBy ?? "recent_activity";
  const ordered = [...matching].sort((a, b) => {
    if (sortBy === "newest_placed") {
      return compareOrderReadPosition(b, a);
    }
    const aTime = isOrderReadTimestamp(a.updated_at ?? "") ? (a.updated_at as string) : a.created_at;
    const bTime = isOrderReadTimestamp(b.updated_at ?? "") ? (b.updated_at as string) : b.created_at;
    const cmp = compareOrderReadPosition({ id: b.id, created_at: bTime }, { id: a.id, created_at: aTime });
    if (cmp !== 0) return cmp;
    return compareOrderReadPosition(b, a);
  });
  return {
    ids: ordered.slice(selection.offset, selection.offset + selection.limit).map((row) => row.id),
    total: matching.length,
    status_counts,
  };
}

/** Historical summary projection; never use as the persisted source reader. */
export function selectMerchantOrderPage<T extends MerchantOrderCandidate>(rows: readonly T[], selection: MerchantOrderSelection, complete = true) {
  return selectPage(rows, selection, complete, classifyOrderFamily);
}
/** All live merchant queries use this exact-evidence classifier. */
export function selectPersistedMerchantOrderPage<T extends MerchantOrderCandidate>(rows: readonly T[], selection: MerchantOrderSelection, complete: boolean) {
  return selectPage(rows, selection, complete, classifyPersistedOrderFamily);
}
