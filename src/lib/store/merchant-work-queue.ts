import {merchantOrderInScope} from "./merchant-order-read-scope";
import type {MerchantOrderCandidate} from "./merchant-order-page";
import {merchantOrderPresentationKind, type MerchantOrderPresentationInput} from "./merchant-order-presentation";

export const MERCHANT_ATTENTION_STATUSES = ["pending_review","paid","packed","refund_requested"] as const;
export function countMerchantStoreWork(rows: readonly MerchantOrderCandidate[], complete: boolean): number {
  if (!complete) throw new Error("Order queue could not be counted completely.");
  const unique = new Set<string>();
  for (const row of rows) {
    if ((row.payment_mode === "live" || row.payment_mode === "free") &&
        MERCHANT_ATTENTION_STATUSES.some(status => status === row.status) &&
        merchantOrderInScope(row,"store")) unique.add(row.id);
  }
  return unique.size;
}

/** Read-only action label; actual mutations stay in existing audited order workflows. */
export function merchantOrderPrimaryAction(order: MerchantOrderPresentationInput & {status?: string | null}): string {
  if (order.status === "pending_review") return "Review payment";
  if (order.status === "refund_requested") return "Review refund";
  if (order.status === "pending" || order.status === "failed" || order.status === "abandoned") return "Check payment status";
  switch (merchantOrderPresentationKind(order)) {
    case "physical": return order.status === "shipped" ? "Track shipment" : "Order details";
    case "digital": return "Review digital delivery";
    case "xp": return "Review benefit";
    case "external_link": return "Review external order";
    case "membership": return "Review membership";
    case "competition": return "Review registration";
    case "competition_mixed":
    case "mixed_products":
    case "unclassified": return "Review order details";
  }
}
