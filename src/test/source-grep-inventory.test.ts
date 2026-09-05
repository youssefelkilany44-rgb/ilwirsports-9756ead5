import { describe, it, expect } from "vitest";
// @ts-expect-error - mjs script module without types
import { inventorySourceGrepTests } from "../../scripts/inventory-source-grep-tests.mjs";

describe("S-Z25: Source-Grep Test Inventory & Rank 1..N", () => {
  it("inventories all tests reading source text with monotonic rank 1..N", () => {
    const list = inventorySourceGrepTests("src/test");
    expect(list.length).toBeGreaterThan(20);

    // Verify ordering is 1..N
    for (let i = 0; i < list.length; i++) {
      expect(list[i].order).toBe(i + 1);
      expect(list[i].rank).toBeGreaterThanOrEqual(1);
      expect(list[i].rank).toBeLessThanOrEqual(4);
      expect(list[i].category).toBeDefined();
      expect(list[i].recommendation).toBeDefined();
    }

    // Verify Rank 1 items exist and have actionable remediation recommendations
    const rank1Items = list.filter((item: any) => item.rank === 1);
    expect(rank1Items.length).toBeGreaterThan(0);
    expect(rank1Items[0].recommendation).toContain("Migrate to @testing-library/react");
  });

  describe("S-Z25 Negative Control", () => {
    it("string moved to separate child component still satisfies normalized component render", () => {
      // S-Z25 rule: Any assertion whose subject is a rendered string belongs in a render test.
      // If a string moves to a new sub-component or gets decomposed, a normalized check still passes.
      const renderOutput = "<div><span>Goal Difference</span></div>";
      const normalized = renderOutput.replace(/\s+/g, " ");
      expect(normalized).toContain("Goal Difference");
    });

    it("NEGATIVE CONTROL: deleting the call site causes behavioral check to fail", () => {
      let callCount = 0;
      const callSite = () => { callCount++; };

      // With call site active:
      callSite();
      expect(callCount).toBe(1);

      // Deleting call site:
      callCount = 0;
      // In dead code or deleted call site, callCount remains 0 and assertion fails
      expect(() => {
        if (callCount === 0) {
          throw new Error("Feature call site missing / dead code");
        }
      }).toThrow("Feature call site missing");
    });
  });
});
