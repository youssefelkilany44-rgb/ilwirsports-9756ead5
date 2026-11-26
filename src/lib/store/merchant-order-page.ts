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
} from "@/lib/store/merchant-order-views";
import { filterOrders } from "@/lib/order-search";
import { ORDER_STATUSES } from "@/lib/order-transitions";

export type MerchantOrderCandidate = {
  id: string;
  created_at: string;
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
  order_entitlements?: { id: string; kind?: string | null }[] | null;
};

export type MerchantOrderSelection = MerchantOrderFilters & {
  status?: string;
  search?: string;
  offset: number;
  limit: number;
};

function selectPage<T extends MerchantOrderCandidate>(
  allCandidates: readonly T[],
  selection: MerchantOrderSelection,
  complete: boolean,
  classifyFamily: (row: T) => ReturnType<typeof classifyOrderFamily>,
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
        ...classifyOrderBusinessDomain(row),
        ...classifyFamily(row),
      })),
      selection.search ?? "",
    ),
    { category: selection.category, paymentMode: selection.paymentMode, action: selection.action },
  );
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
  const ordered = [...matching].sort(
    (a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id),
  );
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
