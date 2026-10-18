// 021 T051 — the negative cases. Checkout must fail closed when there is no rail: no plan and no usable amount.
// A whitespace-only plan ID is not a plan, and a non-integer or zero amount is not an ad-hoc rail.
import { describe, expect, it } from "vitest";
import { recurringRailFor } from "@/lib/membership-recurring-rail";

describe("021 T051 negative rail cases fail closed", () => {
  it("no plan and no amount is none", () => {
    expect(recurringRailFor({ planId: null, amountCents: null })).toBe("none");
    expect(recurringRailFor({ planId: undefined, amountCents: undefined })).toBe("none");
  });

  it("a zero or negative amount is not an ad-hoc rail", () => {
    expect(recurringRailFor({ planId: null, amountCents: 0 })).toBe("none");
    expect(recurringRailFor({ planId: null, amountCents: -1200 })).toBe("none");
  });

  it("a fractional amount in cents is not an ad-hoc rail", () => {
    expect(recurringRailFor({ planId: null, amountCents: 1200.5 })).toBe("none");
  });

  it("a whitespace-only plan ID is not a plan", () => {
    expect(recurringRailFor({ planId: "   ", amountCents: null })).toBe("none");
    expect(recurringRailFor({ planId: "", amountCents: 0 })).toBe("none");
  });
});
