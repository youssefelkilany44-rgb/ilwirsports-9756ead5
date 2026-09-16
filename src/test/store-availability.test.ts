import { describe, expect, it } from "vitest";
import {
  availabilityState,
  availableUnits,
  isProductSoldOut,
  isVariantPurchasable,
} from "@/lib/store-availability";

describe("availableUnits", () => {
  it("prefers the server-derived available column", () => {
    expect(availableUnits({ available: 3, stock: 10, reserved: 9 })).toBe(3);
  });

  it("computes stock minus reserved when available is absent", () => {
    expect(availableUnits({ stock: 12, reserved: 8 })).toBe(4);
  });

  it("never returns negative sellable units", () => {
    expect(availableUnits({ stock: 2, reserved: 9 })).toBe(0);
  });

  it("does not treat Number(null)===0 as evidence of zero availability", () => {
    expect(availableUnits({ available: null, stock: 5, reserved: null })).toBe(5);
  });

  it("truncates fractional values rather than rounding up sellable units", () => {
    expect(availableUnits({ stock: 4.9, reserved: 1.2 })).toBe(3);
  });
});

describe("isVariantPurchasable", () => {
  it("is false when every unit is reserved", () => {
    expect(isVariantPurchasable({ stock: 6, reserved: 6 })).toBe(false);
  });

  it("is always true for preorder regardless of stock", () => {
    expect(isVariantPurchasable({ stock: 0, reserved: 0 }, { preorder: true })).toBe(true);
  });
});

describe("isProductSoldOut", () => {
  it("is true only when no variant is sellable", () => {
    expect(isProductSoldOut([{ stock: 0, reserved: 0 }, { stock: 4, reserved: 4 }])).toBe(true);
    expect(isProductSoldOut([{ stock: 0, reserved: 0 }, { stock: 4, reserved: 3 }])).toBe(false);
  });
});

describe("availabilityState", () => {
  it("uses a single vocabulary for badges", () => {
    expect(availabilityState(0)).toBe("out_of_stock");
    expect(availabilityState(4)).toBe("low_stock");
    expect(availabilityState(5)).toBe("in_stock");
    expect(availabilityState(0, { preorder: true })).toBe("preorder");
  });
});
