import { writeAdminAudit } from "@/lib/admin-audit.server";

type RpcClient = {
  rpc: (fn: string, args: Record<string, unknown>) => Promise<unknown>;
};

export async function restockOrderItemsOrThrow(
  admin: RpcClient,
  input: { orderId: string; actorUserId: string; source: "cancel" | "refund" | "retry" },
): Promise<number> {
  let result: unknown;
  let failure: unknown = null;
  try {
    result = await admin.rpc("restock_order_items", { _order_id: input.orderId });
    if (
      result &&
      typeof result === "object" &&
      "error" in result &&
      (result as { error?: unknown }).error
    ) {
      failure = (result as { error: unknown }).error;
    }
  } catch (error) {
    failure = error;
  }

  if (failure) {
    const reason = failure instanceof Error ? failure.message : String(failure);
    try {
      await writeAdminAudit({
        actorUserId: input.actorUserId,
        action: "order.restock_reconciliation_required",
        targetTable: "orders",
        targetId: input.orderId,
        before: { restock_requested: true },
        after: { restock_reconciled: false },
        metadata: { source: input.source, reason: reason.slice(0, 500) },
      });
    } catch (auditError) {
      console.error("[restock] reconciliation audit failed", auditError);
    }
    throw new Error(
      `ORDER_RESTOCK_RECONCILIATION_REQUIRED: the ${input.source} was recorded, but inventory could not be restored. Review the order audit and retry restock. Reason: ${reason}`,
    );
  }

  const restored =
    result && typeof result === "object" && "data" in result
      ? (result as { data?: unknown }).data
      : result;
  if (typeof restored !== "number" || !Number.isInteger(restored) || restored < 0) {
    const reason = "restock RPC returned an invalid result";
    try {
      await writeAdminAudit({
        actorUserId: input.actorUserId,
        action: "order.restock_reconciliation_required",
        targetTable: "orders",
        targetId: input.orderId,
        before: { restock_requested: true },
        after: { restock_reconciled: false },
        metadata: { source: input.source, reason },
      });
    } catch (auditError) {
      console.error("[restock] invalid-result audit failed", auditError);
    }
    throw new Error(
      `ORDER_RESTOCK_RECONCILIATION_REQUIRED: the ${input.source} was recorded, but inventory returned no valid restoration count. Review the order audit and retry restock.`,
    );
  }
  return restored;
}
