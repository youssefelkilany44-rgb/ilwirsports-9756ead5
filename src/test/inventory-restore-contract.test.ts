/**
 * DEF-05 — cancel/refund inventory restoration contract.
 *
 * Audit outcome: ALREADY_FIXED. The state machine traced end-to-end:
 *  - reserve: reserved += q under (stock-reserved) >= q guard, idempotent,
 *    preorder skipped (20260821140000).
 *  - paid: stock -= q AND reserved -= q, latched reservation_released,
 *    negative clamped + audited (same migration).
 *  - terminal-non-paid: reserved released once via BEFORE trigger latch
 *    (failed/cancelled/abandoned; pending_review keeps its hold).
 *  - explicit restock: latched restock_order_items RPC (FOR UPDATE order-row
 *    lock, stock_restored latch, physical-kind-only, preorder + NULL-kind
 *    skipped, service_role-only) — never a naive read-then-increment.
 *  - callers: cancel + refund restock ONLY when admin opts in AND prev status
 *    is paid|packed (units were actually consumed); shipped/delivered refunds
 *    never auto-restock; partial refunds record audit only.
 *
 * These tests pin the caller gates + RPC guarantees so a future edit cannot
 * silently widen restoration (double restock, digital phantom stock,
 * pending-order stock invention).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const src = (p: string) => readFileSync(join(root, p), "utf8");
const mig = (p: string) =>
  readFileSync(join(root, "..", "supabase", "migrations", p), "utf8");

describe("DEF-05 inventory restoration contract", () => {
  it("cancel restocks only for consumed statuses (paid|packed) and only on opt-in", () => {
    const admin = src("lib/admin.functions.ts");
    expect(admin).toContain(
      "if (data.restock && (prevStatus === \"paid\" || prevStatus === \"packed\"))",
    );
  });

  it("refund restocks only for consumed statuses and never for shipped/delivered", () => {
    // Payment status authority was separated from admin.functions.ts.
    // Test the current implementation, not the obsolete file location.
    const payment = src("lib/admin-payment-status.server.ts");
    expect(payment).toContain('(prevOrdStatus === "paid" || prevOrdStatus === "packed")');
    expect(payment).toContain("data.restock &&");
    expect(payment).toContain('source: "refund"');
  });

  it("partial refunds never touch restock — audit row only", () => {
    const refund = src("lib/refund/refund-order.ts");
    const idx = refund.indexOf("A partial refund must NOT");
    expect(idx).toBeGreaterThan(-1);
    // The partial branch writes an audit row and returns; the restock-carrying
    // updatePaymentStatus call lives only in the fully-refunded branch.
    expect(refund).toContain('action: "admin_partial_refund"');
    const partialBranch = refund.slice(refund.indexOf("} else {", idx), refund.indexOf("} else {", idx) + 900);
    expect(partialBranch).not.toContain("restockOrderItemsOrThrow");
    expect(partialBranch).not.toContain('status: "refunded"');
  });

  it("restock RPC latches per order under a row lock (exactly-once)", () => {
    const rpc = mig("20260916120000_restock_order_items_physical_scope.sql");
    expect(rpc).toContain("FOR UPDATE");
    expect(rpc).toContain("stock_restored");
    expect(rpc).toContain("RETURN 0");
  });

  it("restock RPC restores physical lines only — digital/preorder/NULL-kind skipped", () => {
    const rpc = mig("20260916120000_restock_order_items_physical_scope.sql");
    expect(rpc).toContain("IF r.preorder THEN");
    expect(rpc).toContain("COALESCE(r.kind, '') <> 'physical'");
    expect(rpc).toContain("SET stock = stock + r.quantity");
  });

  it("restock RPC is service_role-only (no direct client invocation)", () => {
    const rpc = mig("20260916120000_restock_order_items_physical_scope.sql");
    expect(rpc).toContain("REVOKE ALL ON FUNCTION public.restock_order_items(uuid) FROM PUBLIC, anon, authenticated");
    expect(rpc).toContain("GRANT EXECUTE ON FUNCTION public.restock_order_items(uuid) TO service_role");
  });

  it("cancel and refund each use the scoped reconciling wrapper (never raw rpc)", () => {
    const admin = src("lib/admin.functions.ts");
    const payment = src("lib/admin-payment-status.server.ts");
    // 1 import + 1 scoped call in each separate source authority.
    expect((admin.match(/restockOrderItemsOrThrow/g) ?? []).length).toBe(2);
    expect((payment.match(/restockOrderItemsOrThrow/g) ?? []).length).toBe(2);
    expect(admin).not.toMatch(/\.rpc\("restock_order_items"/);
    expect(payment).not.toMatch(/\.rpc\("restock_order_items"/);
  });

  it("paid trigger consumes the hold (never releasable later) and clamps negatives", () => {
    const res = mig("20260821140000_stock_reservation.sql");
    expect(res).toContain("reserved = greatest(reserved - r.quantity, 0)");
    expect(res).toContain("NEW.reservation_released := true");
    expect(res).toContain("stock_clamp_negative");
  });

  it("terminal-non-paid releases the hold exactly once and keeps pending_review", () => {
    const res = mig("20260821140000_stock_reservation.sql");
    expect(res).toContain("IN ('failed','cancelled','abandoned')");
    expect(res).toContain("NOT COALESCE(OLD.reservation_released, false)");
  });

  it("manual stock adjust stays a staff-gated correction with a floor (not order flow)", () => {
    const admin = src("lib/admin.functions.ts");
    const idx = admin.indexOf("export const adjustVariantStock");
    expect(idx).toBeGreaterThan(-1);
    const body = admin.slice(idx, idx + 1400);
    expect(body).toContain("executeInventoryAdjustment");
    expect(body).toContain("inventoryAdjustmentInputSchema.parse");
    expect(body.slice(0, body.indexOf("// ============ ADMIN INVITES"))).not.toContain('.update({ stock:');
    const authority = src("lib/store/inventory-adjustment.server.ts");
    expect(authority).toContain("assertStaff(actorId, STORE_WRITE_ROLES)");
    expect(authority).toContain("store_confirm_inventory_adjustment_v1");
  });
});
