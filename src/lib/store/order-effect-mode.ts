/** A paid sandbox order may advance through simulated states, not real delivery. */
export function allowsRealPaidOrderEffect(mode: unknown): boolean {return mode === "live";}
export function allowsRealStoreOrderEffect(mode: unknown): boolean {return mode === "live" || mode === "free";}
export function fulfilmentModeRefusal(mode: unknown, status: string, carrier?:unknown, tracking?:unknown, url?:unknown): string | null {
  if (allowsRealStoreOrderEffect(mode)) return null;
  if ([carrier,tracking,url].some(v=>v !== undefined && v !== null && v !== "")) return "ORDER_MODE_REAL_COURIER_FORBIDDEN";
  if (mode !== "sandbox" && ["packed","shipped","delivered"].includes(status)) return "ORDER_MODE_UNVERIFIED";
  return null;
}

/** Store analytics separates simulated payment events from captured live money. */
export function paidOrderEventMode(mode: unknown): "live" | "preview" | null {
  return mode === "live" ? "live" : mode === "sandbox" ? "preview" : null;
}

/** Both recorded environments can initiate their own verified manual claim. Real effects remain Live-only. */
export function assertQuotedStoreManualPaymentMode(mode: unknown): void {
  if (mode !== "live" && mode !== "sandbox") {
    throw new Error("MANUAL_STORE_PAYMENT_MODE_UNKNOWN: Verify the recorded order environment.");
  }
}

/** Keep saved rail preferences unchanged; intersect only the payable order. */
export function railsForQuotedOrderMode<T extends string>(mode: unknown, rails: readonly T[]): T[] {
  if (mode === "live" || mode === "sandbox") return [...rails];
  return [];
}

/** Staff rejection is a manual-review transition, never a captured payment edit. */
export function assertManualPaymentRejection(
  payment: { provider?: unknown; status?: unknown; order_id?: unknown },
  order: { id?: unknown; status?: unknown } | null | undefined,
): void {
  if ((payment.provider !== "duitnow" && payment.provider !== "whatsapp") ||
      payment.status !== "pending_review" || !order ||
      typeof payment.order_id !== "string" || !payment.order_id ||
      order.id !== payment.order_id || order.status !== "pending_review") {
    throw new Error("MANUAL_PAYMENT_REJECTION_STATE_CONFLICT: Only a linked manual receipt awaiting review may be rejected.");
  }
}
