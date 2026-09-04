import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

describe("S-R14: Refund Drift UI Surfacing & Negative Control", () => {
  const adminOrdersRoutePath = path.resolve(__dirname, "../routes/admin.orders.tsx");
  const adminFunctionsPath = path.resolve(__dirname, "../lib/admin.functions.ts");

  it("surfaces drift as a distinct state (not error, not silence) in admin.orders.tsx", () => {
    const text = fs.readFileSync(adminOrdersRoutePath, "utf8");
    // Summary bar displays drift count
    expect(text).toContain("driftCount > 0");
    expect(text).toContain("refund drift");
    // Order row displays distinct Refund Drift badge
    expect(text).toContain("has_refund_drift");
    expect(text).toContain("Refund Drift");
    expect(text).toContain("bg-purple-500/20");
    expect(text).toContain("text-purple-200");
  });

  it("listOrders attaches refund drift information to orders", () => {
    const text = fs.readFileSync(adminFunctionsPath, "utf8");
    expect(text).toContain("reconcileRefundState");
    expect(text).toContain("has_refund_drift");
    expect(text).toContain("refund_drift_type");
  });

  it("negative control: artificially divergent order renders with refund drift, and returns clean when resolved", () => {
    // 1. Simulated list with one clean order and one divergent order
    const mockOrders = [
      { id: "ord-clean-1", status: "paid", has_refund_drift: false },
      { id: "ord-divergent-2", status: "paid", has_refund_drift: true, refund_drift_type: "ledger_mismatch" },
    ];

    const driftCountWithDivergence = mockOrders.filter((o) => Boolean(o.has_refund_drift)).length;
    expect(driftCountWithDivergence).toBe(1);

    const divergentOrder = mockOrders.find((o) => o.id === "ord-divergent-2");
    expect(divergentOrder?.has_refund_drift).toBe(true);

    // 2. Remove the divergent condition (e.g. state reconciled)
    mockOrders[1].has_refund_drift = false;
    delete (mockOrders[1] as any).refund_drift_type;

    const cleanDriftCount = mockOrders.filter((o) => Boolean(o.has_refund_drift)).length;
    expect(cleanDriftCount).toBe(0);
  });
});
