import { parseMajorUnitsToCents } from "@/lib/provider-amount-check";

export type RefundSnapshotDecision =
  | { kind: "reconcile"; reason: string }
  | { kind: "stale" | "duplicate" }
  | { kind: "partial" | "full"; deltaCents: number; cumulativeCents: number };

/** HitPay charge.updated reports a cumulative refunded_amount, not this event's delta. */
export function planHitpayRefundSnapshot(input: {
  status: string;
  amount?: string;
  refundedAmount?: string;
  currency?: string;
  capturedCents: number;
  capturedCurrency: string;
  previousCents: number;
}): RefundSnapshotDecision {
  const { capturedCents, previousCents } = input;
  const amount = parseMajorUnitsToCents(input.amount);
  const refunded = parseMajorUnitsToCents(input.refundedAmount);
  if (
    !Number.isSafeInteger(capturedCents) ||
    capturedCents <= 0 ||
    !Number.isSafeInteger(previousCents) ||
    previousCents < 0
  ) {
    return { kind: "reconcile", reason: "Invalid captured/refund ledger amount" };
  }
  if (!input.currency || input.currency.toUpperCase() !== input.capturedCurrency.toUpperCase()) {
    return { kind: "reconcile", reason: "Missing or wrong refund currency" };
  }
  if (amount !== capturedCents)
    return { kind: "reconcile", reason: "Original charge amount mismatch" };
  if (refunded === null || refunded <= 0)
    return { kind: "reconcile", reason: "Missing or invalid refunded_amount" };
  if (refunded > capturedCents || previousCents > capturedCents) {
    return { kind: "reconcile", reason: "Refund exceeds captured amount" };
  }
  if (input.status !== (refunded === capturedCents ? "refunded" : "partially_refunded")) {
    return { kind: "reconcile", reason: "Charge status disagrees with refunded_amount" };
  }
  if (refunded < previousCents) return { kind: "stale" };
  if (refunded === previousCents) return { kind: "duplicate" };
  return {
    kind: refunded === capturedCents ? "full" : "partial",
    deltaCents: refunded - previousCents,
    cumulativeCents: refunded,
  };
}

export async function advanceHitpayRefundSnapshot(
  input: Omit<Parameters<typeof planHitpayRefundSnapshot>[0], "previousCents">,
  io: {
    readSettledCents: () => Promise<number>;
    appendDelta: (deltaCents: number, cumulativeCents: number) => Promise<"inserted" | "duplicate">;
    settleFull: () => Promise<void>;
  },
): Promise<RefundSnapshotDecision> {
  const previousCents = await io.readSettledCents();
  const decision = planHitpayRefundSnapshot({ ...input, previousCents });
  if (decision.kind === "partial" || decision.kind === "full") {
    const result = await io.appendDelta(decision.deltaCents, decision.cumulativeCents);
    if (result === "duplicate") return { kind: "duplicate" };
  }
  // A retry after ledger commit but before terminal side effects must finish
  // settlement; the reversal RPC is idempotent and no stock is auto-restocked.
  if (
    decision.kind === "full" ||
    (decision.kind === "duplicate" && previousCents === input.capturedCents)
  ) {
    await io.settleFull();
  }
  return decision;
}
