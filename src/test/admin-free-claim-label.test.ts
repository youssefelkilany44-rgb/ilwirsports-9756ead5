import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { orderStatusLabel } from "@/lib/payment-mode";

describe("orderStatusLabel", () => {
  it("shows RM0 free claims as free claim, not paid", () => {
    expect(orderStatusLabel({ status: "paid", payment_mode: "free", total_cents: 0 })).toBe("free claim");
  });
  it("leaves real paid orders and other statuses alone", () => {
    expect(orderStatusLabel({ status: "paid", payment_mode: "live", total_cents: 8110 })).toBe("paid");
    expect(orderStatusLabel({ status: "paid", payment_mode: "free", total_cents: 500 })).toBe("paid");
    expect(orderStatusLabel({ status: "delivered", payment_mode: "free", total_cents: 0 })).toBe("delivered");
  });
  it("ledger counts entitlements by order, not only free_claim_id", () => {
    const sql = readFileSync("supabase/migrations/20261206110000_free_claim_ledger_entitlement_join.sql", "utf8");
    expect(sql).toContain("JOIN claims c ON c.order_id=e.order_id");
    expect(sql).not.toContain("e.free_claim_id");
  });
});
