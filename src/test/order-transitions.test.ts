import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  ORDER_STATUSES,
  allowedNextStatuses,
  checkOrderTransition,
  isOrderStatus,
  isTerminalOrderStatus,
} from "@/lib/order-transitions";

describe("order transitions", () => {
  it("covers every value of the order_status enum", () => {
    // The graph must know about every state the database can hold; a status
    // missing from it would be rejected as "unrecognised" on a real order.
    const types = readFileSync("src/integrations/supabase/types.ts", "utf8");
    const block = types.slice(types.indexOf("order_status: ["));
    const values = block
      .slice(0, block.indexOf("]"))
      .match(/"[a-z_]+"/g)!
      .map((v) => v.replace(/"/g, ""));
    expect([...ORDER_STATUSES].sort()).toEqual(values.sort());
  });

  it("allows the normal fulfilment path end to end", () => {
    const path = ["pending", "paid", "packed", "shipped", "delivered"];
    for (let i = 0; i < path.length - 1; i++) {
      expect(checkOrderTransition(path[i], path[i + 1]), `${path[i]} -> ${path[i + 1]}`).toEqual({
        ok: true,
        noop: false,
      });
    }
  });

  it("treats a self-transition as a legal no-op", () => {
    // The admin screen saves a tracking number by re-sending the CURRENT
    // status. Rejecting that would break fixing a mistyped tracking number.
    for (const status of ORDER_STATUSES) {
      expect(checkOrderTransition(status, status), status).toEqual({ ok: true, noop: true });
    }
  });

  it("refuses to ship goods that were never paid for", () => {
    const r = checkOrderTransition("pending", "delivered");
    expect(r.ok).toBe(false);
    expect((r as { reason: string }).reason).toContain("not been paid");
  });

  it("refuses to resurrect a cancelled order", () => {
    expect(checkOrderTransition("cancelled", "paid").ok).toBe(false);
    expect(checkOrderTransition("cancelled", "shipped").ok).toBe(false);
    // Captured then cancelled still has to be refundable.
    expect(checkOrderTransition("cancelled", "refunded").ok).toBe(true);
  });

  it("refuses to un-refund money already returned", () => {
    for (const to of ORDER_STATUSES) {
      if (to === "refunded") continue;
      expect(checkOrderTransition("refunded", to).ok, `refunded -> ${to}`).toBe(false);
    }
    expect(isTerminalOrderStatus("refunded")).toBe(true);
  });

  it("refuses to cancel an order that is already with the courier", () => {
    const r = checkOrderTransition("shipped", "cancelled");
    expect(r.ok).toBe(false);
    expect((r as { reason: string }).reason).toContain("courier");
    // Refunds from shipped go through refund_requested → the payment refund
    // workflow, not a direct status write from the fulfillment path.
    expect(checkOrderTransition("shipped", "refunded").ok).toBe(false);
    expect(checkOrderTransition("shipped", "refund_requested").ok).toBe(true);
  });

  it("refuses to reopen a delivered order", () => {
    expect(checkOrderTransition("delivered", "pending").ok).toBe(false);
    expect(checkOrderTransition("delivered", "packed").ok).toBe(false);
    expect(checkOrderTransition("delivered", "refund_requested").ok).toBe(true);
  });

  it("lets a refund request be resolved either way", () => {
    expect(checkOrderTransition("refund_requested", "refunded").ok).toBe(true);
    expect(checkOrderTransition("refund_requested", "delivered").ok).toBe(true);
  });

  it("rejects a status that is not in the enum at all", () => {
    const r = checkOrderTransition("paid", "banana");
    expect(r.ok).toBe(false);
    expect((r as { reason: string }).reason).toContain("not an order status");
  });

  it("refuses to write over a row whose current state it does not recognise", () => {
    const r = checkOrderTransition("something_else", "paid");
    expect(r.ok).toBe(false);
    expect((r as { reason: string }).reason).toContain("unrecognised");
  });

  it("explains the legal moves instead of just saying no", () => {
    const r = checkOrderTransition("paid", "delivered");
    expect(r.ok).toBe(false);
    expect((r as { reason: string }).reason).toContain("packed");
  });

  it("validates the status type guard", () => {
    expect(isOrderStatus("paid")).toBe(true);
    expect(isOrderStatus("PAID")).toBe(false);
    expect(isOrderStatus(null)).toBe(false);
    expect(allowedNextStatuses("nope")).toEqual([]);
  });
});

describe("the server is the authority, not the admin screen", () => {
  it("updateOrderStatus checks the transition before writing", () => {
    const src = readFileSync("src/lib/admin.functions.ts", "utf8");
    const handler = src.slice(src.indexOf("export const updateOrderStatus"));
    const body = handler.slice(0, handler.indexOf("export const ", 10));
    expect(body).toContain("checkOrderTransition");
    // The check must come BEFORE the update, not after it.
    expect(body.indexOf("checkOrderTransition")).toBeLessThan(body.indexOf('.update(update)'));
  });

  it("cancelOrder reads the same graph rather than its own hand-written list", () => {
    const src = readFileSync("src/lib/admin.functions.ts", "utf8");
    const handler = src.slice(src.indexOf("export const cancelOrder"));
    const body = handler.slice(0, handler.indexOf("export const ", 10));
    expect(body).toContain("checkOrderTransition");
  });
});
