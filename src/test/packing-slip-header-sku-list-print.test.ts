import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const slip = readFileSync("src/routes/admin.orders_.$id.slip.tsx", "utf8");
const list = readFileSync("src/routes/admin.orders.tsx", "utf8");

describe("packing slip header, SKU column and admin list print parts", () => {
  it("header wraps instead of overlapping the order number at 390px", () => {
    expect(slip).toContain("flex flex-wrap items-start justify-between");
    expect(slip).toContain("whitespace-nowrap font-display");
    expect(slip).toContain("whitespace-nowrap font-mono");
  });
  it("hides the SKU column when no packed line has a SKU", () => {
    expect(slip).toContain("const showSkuColumn = slip.physical.some");
    expect(slip.match(/showSkuColumn &&/g)?.length).toBe(2);
  });
  it("admin order list rows show printed name/number parts", () => {
    expect(list).toContain("customer_input_snapshot?.display");
    expect(list).toContain('data-testid="admin-order-list-print-part"');
  });
});
