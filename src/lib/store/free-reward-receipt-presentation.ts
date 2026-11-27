import {
  freeRewardReceiptReadSchema,
  freeRewardReceiptSchema,
  unavailableFreeRewardReceipt,
  type FreeRewardReceipt,
} from "./free-reward-receipt";
import { isPaidFulfillmentStatus } from "./order-status";

/** Presentation gate only: pass the authenticated order receipt, never URL data alone. */
export function confirmedFreeClaimOrderId(
  order: unknown,
  requestedOrderId: string | undefined,
): string | null {
  if (!order || typeof order !== "object" || !requestedOrderId) return null;
  const row = order as Record<string, unknown>;
  const requested = freeRewardReceiptReadSchema.safeParse({ claim_order_id: requestedOrderId });
  const returned = freeRewardReceiptReadSchema.safeParse({ claim_order_id: row.order_id });
  if (
    !requested.success ||
    !returned.success ||
    !returned.data.claim_order_id ||
    returned.data.claim_order_id !== requested.data.claim_order_id ||
    row.payment_mode !== "free" ||
    row.total_cents !== 0 ||
    !isPaidFulfillmentStatus(row.status)
  )
    return null;
  const payment =
    typeof row.payment_status === "string"
      ? row.payment_status.trim().toLowerCase()
      : row.payment_status;
  if (payment != null && payment !== "" && payment !== "paid" && payment !== "succeeded")
    return null;
  return returned.data.claim_order_id;
}

/** Render only the authenticated receipt for this exact optional claim context. */
export function rewardReceiptForContext(raw: unknown, claimOrderId?: string): FreeRewardReceipt {
  const request = freeRewardReceiptReadSchema.safeParse(
    claimOrderId === undefined ? {} : { claim_order_id: claimOrderId },
  );
  const result = freeRewardReceiptSchema.safeParse(raw);
  if (!request.success || !result.success) return unavailableFreeRewardReceipt();
  if (
    result.data.state !== "unavailable" &&
    result.data.claim_order_id !== (request.data.claim_order_id ?? null)
  ) {
    return unavailableFreeRewardReceipt();
  }
  return result.data;
}
