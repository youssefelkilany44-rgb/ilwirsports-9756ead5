import { describe, expect, it } from "vitest";
import { commercePricingCanary, hasInvalidInventory } from "@/lib/store-health-checks";

describe("Store health evidence", () => {
  it("uses the actual commerce kernel's physical and mixed regression baskets", () => {
    expect(commercePricingCanary()).toEqual({ ok: true, physicalCents: 21263, mixedCents: 28768 });
  });
  it("cannot hide an oversubscribed variant behind another variant's stock", () => {
    expect(hasInvalidInventory([{ stock: 1, reserved: 2 }, { stock: 100, reserved: 0 }])).toBe(true);
    expect(hasInvalidInventory([{ stock: 0, reserved: 0 }, { stock: 5, reserved: 5 }])).toBe(false);
  });
  it.each([[-1,0],[0,-1],[2,0.5],[NaN,0],[1,Infinity]])("rejects invalid stock %s / reserved %s", (stock,reserved) => {
    expect(hasInvalidInventory([{ stock, reserved }])).toBe(true);
  });
});
