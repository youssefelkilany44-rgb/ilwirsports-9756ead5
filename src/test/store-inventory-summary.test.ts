import { describe, it, expect } from "vitest";
import {
  summarizeInventory,
  type InventoryProduct,
} from "@/lib/store-inventory-summary.functions";
import { LOW_STOCK_THRESHOLD } from "@/lib/store-badges";

const products: InventoryProduct[] = [
  { is_active: true, product_variants: [{ stock: 20, reserved: 3 }, { stock: 5, reserved: 0 }] }, // total 25 stock, 3 held
  { is_active: true, product_variants: [{ stock: 4, reserved: 1 }] }, // low stock (4 < 10)
  { is_active: false, product_variants: [{ stock: 100, reserved: 0 }] }, // inactive: counts stock, not active/low
  { is_active: true, product_variants: [] }, // active, 0 stock -> low
];

describe("summarizeInventory", () => {
  const s = summarizeInventory(products);

  it("counts total and active products", () => {
    expect(s.totalProducts).toBe(4);
    expect(s.activeProducts).toBe(3);
  });

  it("sums physical stock across all variants", () => {
    expect(s.physicalStock).toBe(25 + 4 + 100 + 0);
  });

  it("sums reserved holds", () => {
    expect(s.reservedHeld).toBe(3 + 1);
  });

  it("net available = physical - reserved, never negative", () => {
    expect(s.netAvailable).toBe(129 - 4);
  });

  it("low stock counts only active products under the shared threshold (0 is low)", () => {
    expect(LOW_STOCK_THRESHOLD).toBe(10);
    expect(s.lowStockProducts).toBe(2); // the 4-stock and the 0-stock active products
  });

  it("clamps negative/garbage variant values to 0", () => {
    const g = summarizeInventory([
      { is_active: true, product_variants: [{ stock: -5, reserved: -2 }] },
    ]);
    expect(g.physicalStock).toBe(0);
    expect(g.reservedHeld).toBe(0);
    expect(g.netAvailable).toBe(0);
  });

  it("handles empty input", () => {
    const e = summarizeInventory([]);
    expect(e).toEqual({
      totalProducts: 0,
      activeProducts: 0,
      physicalStock: 0,
      reservedHeld: 0,
      netAvailable: 0,
      lowStockProducts: 0,
    });
  });
});
