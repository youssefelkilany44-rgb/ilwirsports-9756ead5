/**
 * Spec037 A16 — complete-set merchant order faceting and exact pagination.
 * This is a projection only: never infers paid revenue or grants fulfilment.
 * All order candidates must come from a FULL, authorized server read.
 */
import { classifyOrderFamily } from "@/lib/store/order-family";
import { classifyOrderBusinessDomain } from "@/lib/store/order-business-domain";
import {
  applyMerchantOrderFilters,
  type MerchantOrderFilters,
} from "@/lib/store/merchant-order-views";
import { filterOrders } from "@/lib/order-search";
import { compareOrderReadPosition, isOrderReadTimestamp } from "./order-read-timestamp";

export type MerchantOrderCandidate = {
  id: string;
  created_at: string;
  status: string;
  payment_mode: string | null;
  user_id?: string | null;
  shipping_name?: string | null;
  guest_email?: string | null;
  shipping_phone?: string | null;
  shipping_city?: string | null;
  order_items?: { id: string; variant_id?: string | null }[] | null;
  commerce_quote?: unknown;
  order_entitlements?: { id: string; kind?: string | null }[] | null;
  total_cents?: number | null;
  free_claims?: { id: string }[] | null;
  payments?: { id: string; provider: string; status: string; created_at: string }[] | null;
};

export type MerchantOrderSelection = MerchantOrderFilters & {
  status?: string;
  paymentStatus?: string;
  search?: string;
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
export function selectMerchantOrderPage<T extends MerchantOrderCandidate>(
  allCandidates: readonly T[],
  selection: MerchantOrderSelection,
  complete = true,
): { ids: string[]; total: number; status_counts: Record<string, number> } {
  // A truncated scan cannot produce a database-wide total or genuine page.
  if (!complete)
    throw new Error(
      "Merchant order query exceeded its safe read limit. Narrow the date or payment filters; no partial total is shown.",
    );
  const byFacet = applyMerchantOrderFilters(
    filterOrders(
      allCandidates.map((row) => ({
        ...row,
        order_entitlements: Array.isArray(row.order_entitlements)
          ? row.order_entitlements
          : row.order_entitlements
            ? [row.order_entitlements]
            : [],
        ...classifyOrderBusinessDomain(row),
        ...classifyOrderFamily(row),
      })),
      selection.search ?? "",
    ),
    { category: selection.category, paymentMode: selection.paymentMode, action: selection.action },
  ).filter(
    (row) =>
      !selection.paymentStatus ||
      latestOrderPayment(row.payments)?.status === selection.paymentStatus,
  );
  const status_counts: Record<string, number> = { all: byFacet.length };
  for (const row of byFacet) {
    status_counts[row.status] = (status_counts[row.status] ?? 0) + 1;
  }
  const matching = selection.status
    ? byFacet.filter((row) => row.status === selection.status)
    : byFacet;
  if (
    matching.some(
      (row) => !isOrderReadTimestamp(row.created_at) || typeof row.id !== "string" || !row.id,
    )
  ) {
    throw new Error("Order chronology could not be verified.");
  }
  // Equal timestamps require a unique, repeatable id tiebreaker.
  const ordered = [...matching].sort((a, b) => compareOrderReadPosition(b, a));
  return {
    ids: ordered.slice(selection.offset, selection.offset + selection.limit).map((row) => row.id),
    total: matching.length,
    status_counts,
  };
}
