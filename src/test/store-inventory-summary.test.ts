import { describe, it, expect } from "vitest";
import {
  summarizeInventory,
  type InventoryProduct,
} from "@/lib/store-inventory-summary.functions";
import { LOW_STOCK_THRESHOLD } from "@/lib/store-badges";

const products: InventoryProduct[] = [
  { product_kind: "physical", status: "published", is_active: true,
    product_variants: [{ stock: 20, reserved: 3 }, { stock: 5, reserved: 0 }] },
  { product_kind: "physical", status: "published", is_active: true,
    product_variants: [{ stock: 4, reserved: 1 }] },
  { product_kind: "physical", status: "archived", is_active: false,
    product_variants: [{ stock: 100, reserved: 0 }] },
  { product_kind: "physical", status: "published", is_active: true,
    product_variants: [] },
  { product_kind: "physical", status: "draft", is_active: false,
    product_variants: [{ stock: 45, reserved: 0 }] },
  { product_kind: "digital_download", status: "published", is_active: true,
    product_variants: [{ stock: 1_000_000, reserved: 0 }] },
  { product_kind: "power_up", status: "published", is_active: true,
    product_variants: [{ stock: 1_000_000, reserved: 0 }] },
];

describe("Spec 037 truthful physical inventory summary", () => {
  const summary = summarizeInventory(products);

  it("keeps total and active catalog product counts independent of kind", () => {
    expect(summary.totalProducts).toBe(7);
    expect(summary.activeProducts).toBe(5);
  });

  it("never counts virtual/digital placeholders as physical stock", () => {
    expect(summary.physicalStock).toBe(174);
    expect(summary.physicalStock).not.toBe(2_000_174);
  });

  it("counts physical on-hand, reservations and on-hand less holds", () => {
    expect(summary.reservedHeld).toBe(4);
    expect(summary.netAvailable).toBe(170);
  });

  it("separates physically held archived/draft inventory from live sellable", () => {
    expect(summary.liveAvailable).toBe(25);
  });

  it("counts low-stock warnings only for live published physical merchandise", () => {
    expect(LOW_STOCK_THRESHOLD).toBe(10);
    expect(summary.lowStockProducts).toBe(2);
  });

  it("fails closed for untyped and nonphysical goods, even with huge stock", () => {
    const result = summarizeInventory([
      { is_active: true, status: "published", product_kind: null, product_variants: [{ stock: 1_000_000 }] },
      { is_active: true, status: "published", product_kind: "external_link", product_variants: [{ stock: 1_000_000 }] },
    ]);
    expect(result.physicalStock).toBe(0);
    expect(result.liveAvailable).toBe(0);
    expect(result.lowStockProducts).toBe(0);
  });

  it("clamps negative or nonfinite stock and reservations to zero", () => {
    const result = summarizeInventory([
      { product_kind: "physical", status: "published", is_active: true,
        product_variants: [{ stock: -5, reserved: -2 }, { stock: Number.NaN, reserved: Number.POSITIVE_INFINITY }] },
    ]);
    expect(result.physicalStock).toBe(0);
    expect(result.reservedHeld).toBe(0);
    expect(result.netAvailable).toBe(0);
    expect(result.liveAvailable).toBe(0);
  });

  it("supports empty catalogs without invented inventory", () => {
    expect(summarizeInventory([])).toEqual({
      totalProducts: 0,
      activeProducts: 0,
      physicalStock: 0,
      reservedHeld: 0,
      netAvailable: 0,
      liveAvailable: 0,
      lowStockProducts: 0,
    });
  });
});
