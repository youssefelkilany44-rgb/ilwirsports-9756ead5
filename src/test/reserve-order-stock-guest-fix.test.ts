import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * Guest orders are created with user_id = NULL. reserve_order_stock must detect a
 * MISSING order via NOT FOUND, never by a null owner — otherwise every guest
 * checkout throws ORDER_NOT_FOUND and the pending order is deleted.
 */
const sql = readFileSync(
  "supabase/migrations/20260823160000_reserve_order_stock_guest_fix.sql",
  "utf8",
);

describe("reserve_order_stock — guest order fix", () => {
  it("recreates the function", () => {
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.reserve_order_stock(_order_id uuid)");
  });

  it("detects a missing order with NOT FOUND, not a null owner", () => {
    expect(sql).toMatch(/IF NOT FOUND THEN\s*RAISE EXCEPTION 'ORDER_NOT_FOUND'/);
    // the buggy null-owner existence test must be gone
    expect(sql).not.toMatch(/IF _owner IS NULL THEN\s*RAISE EXCEPTION 'ORDER_NOT_FOUND'/);
  });

  it("guards the ownership check so a null (guest) owner is never a violation", () => {
    expect(sql).toContain("_uid IS NOT NULL AND _owner IS NOT NULL AND _owner <> _uid");
  });

  it("preserves the atomic reservation + idempotent retry", () => {
    expect(sql).toContain("(stock - reserved) >= r.quantity");
    expect(sql).toContain("INSUFFICIENT_STOCK");
    expect(sql).toMatch(/_already IS NOT NULL THEN\s*RETURN/);
  });
});
