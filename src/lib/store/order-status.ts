/** Order states that represent confirmed payment throughout physical fulfillment. */
export const PAID_FULFILLMENT_STATUSES = ["paid", "packed", "shipped", "delivered"] as const;

const PAID_FULFILLMENT_STATUS_SET: ReadonlySet<string> = new Set(PAID_FULFILLMENT_STATUSES);

export function isPaidFulfillmentStatus(status: unknown): status is (typeof PAID_FULFILLMENT_STATUSES)[number] {
  return typeof status === "string" && PAID_FULFILLMENT_STATUS_SET.has(status.trim().toLowerCase());
}
