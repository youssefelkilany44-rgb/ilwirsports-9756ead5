import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

describe("T302/T303: Guest order survival on reservation failure", () => {
  it("guest-checkout.functions.ts updates order status to failed instead of deleting order", () => {
    const code = readFileSync("src/lib/guest-checkout.functions.ts", "utf8");
    // Ensure delete() on orders is removed from the reserveErr block
    expect(code).not.toMatch(/reserveErr[\s\S]*?\.delete\(\)\.eq\("id", order\.id\)/);
    // Ensure update to failed status is present
    expect(code).toMatch(/reserveErr[\s\S]*?\.update\(\{[\s\S]*?status:\s*"failed"/);
  });

  it("orders.functions.ts member checkout updates order status to failed instead of deleting order", () => {
    const code = readFileSync("src/lib/orders.functions.ts", "utf8");
    expect(code).not.toMatch(/reserveErr[\s\S]*?\.delete\(\)\.eq\("id", order\.id\)/);
    expect(code).toMatch(/reserveErr[\s\S]*?\.update\(\{[\s\S]*?status:\s*"failed"/);
  });
});
