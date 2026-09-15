import { beforeEach, describe, expect, it, vi } from "vitest";

const { writeAdminAudit } = vi.hoisted(() => ({
  writeAdminAudit: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/admin-audit.server", () => ({ writeAdminAudit }));

import { restockOrderItemsOrThrow } from "@/lib/restock-reconciliation.server";

const input = {
  orderId: "order-1",
  actorUserId: "admin-1",
  source: "refund" as const,
};

describe("restock reconciliation boundary", () => {
  beforeEach(() => vi.clearAllMocks());

  it("treats a resolved Supabase error as a failed restock and records an audit", async () => {
    const admin = {
      rpc: vi.fn().mockResolvedValue({ data: null, error: { message: "permission denied" } }),
    };

    await expect(restockOrderItemsOrThrow(admin, input)).rejects.toThrow(
      "ORDER_RESTOCK_RECONCILIATION_REQUIRED",
    );
    expect(writeAdminAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "order.restock_reconciliation_required",
        targetId: "order-1",
        metadata: expect.objectContaining({ source: "refund" }),
      }),
    );
  });

  it("returns the restored line count on success", async () => {
    const admin = { rpc: vi.fn().mockResolvedValue({ data: 3, error: null }) };
    await expect(restockOrderItemsOrThrow(admin, input)).resolves.toBe(3);
    expect(writeAdminAudit).not.toHaveBeenCalled();
  });

  it("rejects a malformed success payload instead of treating it as zero restocked", async () => {
    const admin = {
      rpc: vi.fn().mockResolvedValue({ data: { unexpected: true }, error: null }),
    };

    await expect(restockOrderItemsOrThrow(admin, input)).rejects.toThrow(
      "ORDER_RESTOCK_RECONCILIATION_REQUIRED",
    );
    expect(writeAdminAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "order.restock_reconciliation_required",
        targetId: "order-1",
        metadata: expect.objectContaining({
          source: "refund",
          reason: expect.stringContaining("invalid"),
        }),
      }),
    );
  });

  it("surfaces rejected RPCs instead of pretending stock was restored", async () => {
    const admin = { rpc: vi.fn().mockRejectedValue(new Error("database unavailable")) };
    await expect(restockOrderItemsOrThrow(admin, { ...input, source: "retry" })).rejects.toThrow(
      "inventory could not be restored",
    );
    expect(writeAdminAudit).toHaveBeenCalledTimes(1);
  });
});
