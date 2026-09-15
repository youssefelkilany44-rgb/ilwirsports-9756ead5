/**
 * One definition of "can a customer buy this?".
 *
 * THE BUG THIS PINS
 *
 * Every public surface used to decide availability with `(variant.stock ?? 0) > 0`.
 * `stock` is ON-HAND quantity; the sellable quantity is `stock - reserved`,
 * because `reserved` is the hold another shopper's pending order already took.
 * The database agrees — `reserve_order_stock` refuses with
 * `where (stock - reserved) >= r.quantity` — so a fully-reserved variant was
 * advertised as buyable and then refused at the add. The storefront and the
 * authority disagreed by construction.
 *
 * `available` is the server-derived sellable number (migration
 * 20260914050000). These tests fix the precedence rules, the fallback that keeps
 * the app working BEFORE that migration is applied, and the preorder carve-out.
 */
import { describe, expect, it } from "vitest";
import {
  LOW_STOCK_THRESHOLD,
  availabilityState,
  availableUnits,
  isProductSoldOut,
  isVariantPurchasable,
  sumAvailable,
} from "@/lib/store-availability";

describe("availableUnits — precedence of evidence", () => {
  it("prefers the server-derived `available` above everything else", () => {
    // Even if a caller passes a contradictory stock/reserved pair, the server's
    // derived number wins. It is the only one that came from the authority.
    expect(availableUnits({ available: 7, stock: 99, reserved: 5 })).toBe(7);
  });

  it("computes stock - reserved when `available` is absent but both are known", () => {
    // This is the service-role / server-context path.
    expect(availableUnits({ stock: 10, reserved: 4 })).toBe(6);
  });

  it("REGRESSION: a fully-reserved variant has zero sellable units", () => {
    // stock = 1, reserved = 1 -> nothing is actually buyable. Under the old
    // `stock > 0` rule this read as "in stock".
    expect(availableUnits({ available: 0, stock: 1, reserved: 1 })).toBe(0);
    expect(availableUnits({ stock: 1, reserved: 1 })).toBe(0);
    expect(isVariantPurchasable({ available: 0, stock: 1, reserved: 1 })).toBe(false);
  });

  it("falls back to `stock` when the derived column is absent", () => {
    // Pre-migration behaviour, preserved exactly so nothing regresses while
    // 20260914050000 is pending.
    expect(availableUnits({ stock: 3 })).toBe(3);
  });

  it("never returns a negative number", () => {
    // reserved can exceed stock transiently; availability must clamp, not go
    // negative (a negative would make `> 0` false anyway, but it would also
    // corrupt any sum and any "N left" label).
    expect(availableUnits({ stock: 1, reserved: 5 })).toBe(0);
    expect(availableUnits({ available: -4 })).toBe(0);
  });

  it("treats missing, null and non-numeric input as zero", () => {
    expect(availableUnits(null)).toBe(0);
    expect(availableUnits(undefined)).toBe(0);
    expect(availableUnits({})).toBe(0);
    expect(availableUnits({ stock: null })).toBe(0);
    expect(availableUnits({ stock: Number.NaN })).toBe(0);
    expect(availableUnits({ stock: Number.POSITIVE_INFINITY })).toBe(0);
    expect(availableUnits({ available: "not a number" as unknown as number })).toBe(0);
  });

  it("defers to stock when `available` is absent or null — never Number(null) -> 0", () => {
    // The public variant view has no `available` column until migration
    // 20260914050000 lands, and normalizeProduct maps the missing key to
    // null. Null must mean "unknown" and fall through to stock; coercing it
    // to 0 sold out every XP power-up on the live storefront (stock 1,000,000).
    expect(availableUnits({ available: null, stock: 3 })).toBe(3);
    expect(availableUnits({ available: undefined, stock: 3 })).toBe(3);
    expect(availableUnits({ available: 0, stock: 3 })).toBe(0);
    expect(isVariantPurchasable({ available: null, stock: 3 })).toBe(true);
    expect(isVariantPurchasable({ available: 0, stock: 3 })).toBe(false);
  });

  it("truncates fractional units rather than inventing half an item", () => {
    expect(availableUnits({ available: 2.9 })).toBe(2);
    expect(availableUnits({ stock: 3.7, reserved: 0 })).toBe(3);
  });
});

describe("isVariantPurchasable — the preorder carve-out", () => {
  it("always allows a preorder, even at zero sellable units", () => {
    // Preorder stock is oversell-semantic and is deliberately NOT
    // reservation-managed (20260821140000 skips preorder lines). Treating a
    // preorder as out-of-stock would be a new bug, not a fix.
    expect(isVariantPurchasable({ available: 0 }, { preorder: true })).toBe(true);
    expect(isVariantPurchasable({ stock: 0, reserved: 0 }, { preorder: true })).toBe(true);
    expect(isVariantPurchasable(null, { preorder: true })).toBe(true);
  });

  it("refuses at zero sellable units and allows above zero", () => {
    expect(isVariantPurchasable({ available: 0 })).toBe(false);
    expect(isVariantPurchasable({ available: 1 })).toBe(true);
  });

  it("is false for a missing variant", () => {
    expect(isVariantPurchasable(null)).toBe(false);
    expect(isVariantPurchasable(undefined)).toBe(false);
  });
});

describe("sumAvailable", () => {
  it("returns null when the variants array is absent, so callers can tell 'unknown' from 'zero'", () => {
    // The badge layer relies on this distinction: null means "no reading", and
    // must not be rendered as "Sold out".
    expect(sumAvailable(null)).toBeNull();
    expect(sumAvailable(undefined)).toBeNull();
  });

  it("returns 0 for an empty array — a real, known zero", () => {
    expect(sumAvailable([])).toBe(0);
  });

  it("sums sellable units across variants, not on-hand stock", () => {
    expect(sumAvailable([{ available: 2 }, { available: 0 }, { available: 3 }])).toBe(5);
    // Mixed shapes: derived where present, computed where not.
    expect(sumAvailable([{ available: 2 }, { stock: 5, reserved: 1 }])).toBe(6);
  });

  it("REGRESSION: a product whose units are all reserved sums to zero", () => {
    expect(sumAvailable([{ stock: 1, reserved: 1 }, { stock: 2, reserved: 2 }])).toBe(0);
  });
});

describe("isProductSoldOut", () => {
  it("is sold out only when NO variant is purchasable", () => {
    expect(isProductSoldOut([{ available: 0 }, { available: 0 }])).toBe(true);
    // One sellable size means the product is buyable.
    expect(isProductSoldOut([{ available: 0 }, { available: 1 }])).toBe(false);
  });

  it("is sold out for a product with no variants at all", () => {
    expect(isProductSoldOut([])).toBe(true);
    expect(isProductSoldOut(null)).toBe(true);
  });

  it("is never sold out for a preorder", () => {
    expect(isProductSoldOut([{ available: 0 }], { preorder: true })).toBe(false);
    expect(isProductSoldOut([], { preorder: true })).toBe(false);
  });
});

describe("availabilityState — one vocabulary for badges, labels and a11y", () => {
  it("bands zero, low and healthy correctly", () => {
    expect(availabilityState(0)).toBe("out_of_stock");
    expect(availabilityState(1)).toBe("low_stock");
    expect(availabilityState(LOW_STOCK_THRESHOLD - 1)).toBe("low_stock");
    expect(availabilityState(LOW_STOCK_THRESHOLD)).toBe("in_stock");
    expect(availabilityState(999)).toBe("in_stock");
  });

  it("reports preorder regardless of units", () => {
    expect(availabilityState(0, { preorder: true })).toBe("preorder");
    expect(availabilityState(50, { preorder: true })).toBe("preorder");
  });
});
