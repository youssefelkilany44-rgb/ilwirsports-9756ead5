/** Read-only filters over the signed-in customer's server-authorized order history. */
export type CustomerOrderView = "all" | "awaiting_payment" | "active" | "complete" | "refunds";

export interface CustomerOrderStatus {
  status: string;
}

export function filterCustomerOrderHistory<T extends CustomerOrderStatus>(
  orders: readonly T[],
  view: CustomerOrderView,
): T[] {
  if (view === "all") return [...orders];
  const states: Record<Exclude<CustomerOrderView, "all">, ReadonlySet<string>> = {
    awaiting_payment: new Set(["pending", "pending_review"]),
    active: new Set(["paid", "packed", "shipped"]),
    complete: new Set(["delivered"]),
    refunds: new Set(["refund_requested", "refunded", "cancelled", "failed", "abandoned"]),
  };
  return orders.filter((order) => states[view].has(order.status));
}
