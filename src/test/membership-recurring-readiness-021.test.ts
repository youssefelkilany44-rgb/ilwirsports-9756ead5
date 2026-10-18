// 021 T051 / FR-032 — the recurring rail: a plan ID uses the plan, a plan-less tier with a positive amount uses the
// ad-hoc path, and checkout fails closed only when neither exists. Billing is source-checked to call the rule before
// any provider request. The HitPay gateway is not called here; live HitPay stays UNVERIFIED and in sandbox.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { recurringRailFor } from "@/lib/membership-recurring-rail";

const ROOT = join(__dirname, "..", "..");
const BILLING = readFileSync(join(ROOT, "src/lib/membership-billing.functions.ts"), "utf8");

describe("021 T051 recurring rail", () => {
  it("a tier with a HitPay plan ID uses the plan", () => {
    expect(recurringRailFor({ planId: "plan_123", amountCents: 1200 })).toBe("plan");
  });

  it("a plan-less tier with a positive amount uses the ad-hoc path", () => {
    expect(recurringRailFor({ planId: null, amountCents: 1200 })).toBe("adhoc");
    expect(recurringRailFor({ planId: undefined, amountCents: 2900 })).toBe("adhoc");
  });

  it("billing consults the rule before any provider request", () => {
    const rule = BILLING.indexOf("recurringRailFor({ planId, amountCents })");
    // The code's call site, not the doc comment that also names the endpoint.
    const providerPost = BILLING.indexOf("hitpayHost(intentMode)}/v1/recurring-billing");
    expect(rule).toBeGreaterThan(-1);
    expect(providerPost).toBeGreaterThan(-1);
    expect(rule).toBeLessThan(providerPost);
  });

  it("billing keeps its plan and ad-hoc payload branches", () => {
    expect(BILLING).toContain("payload.plan_id = String(planId);");
    expect(BILLING).toContain("payload.amount = Number((amountCents / 100).toFixed(2));");
  });
});
