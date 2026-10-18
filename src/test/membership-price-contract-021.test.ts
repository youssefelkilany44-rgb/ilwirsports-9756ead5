// 021 T048 / FR-044, FR-032 — the membership price contract. The price comes from the tier row, never a
// literal. A NULL HitPay plan ID is valid and uses the ad-hoc recurring path (amount + cycle, plan_id null).
// Source-level: the recurring call needs the HitPay gateway, which is not called here. Live HitPay is UNVERIFIED.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const BILLING = readFileSync(join(ROOT, "src/lib/membership-billing.functions.ts"), "utf8");

describe("021 T048 membership price contract", () => {
  it("reads the tier price and currency from the tier row", () => {
    expect(BILLING).toContain('"price_monthly_cents, price_yearly_cents, currency, active, hitpay_plan_monthly_id, hitpay_plan_yearly_id"');
    expect(BILLING).toContain("tierRow.currency");
  });

  it("never hardcodes RM19.90 or its cent value", () => {
    expect(BILLING).not.toMatch(/\b19\.90\b/);
    expect(BILLING).not.toMatch(/\b1990\b/);
  });

  it("a NULL plan ID takes the ad-hoc path: plan_id is null and amount and cycle are sent", () => {
    expect(BILLING).toContain("payload.plan_id = null;");
    expect(BILLING).toContain("payload.amount = Number((amountCents / 100).toFixed(2));");
    expect(BILLING).toContain('payload.cycle = data.cycle === "yearly" ? "yearly" : "monthly";');
  });

  it("only a set plan ID is sent as plan_id, so the plan path and the ad-hoc path never mix", () => {
    expect(BILLING).toContain("if (planId) {");
    expect(BILLING).toContain("payload.plan_id = String(planId);");
  });
});
