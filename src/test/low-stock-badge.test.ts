import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { lowStockLabel, badgeLabel, deriveBadges, LOW_STOCK_THRESHOLD } from "@/lib/store-badges";

/**
 * The low-stock badge must always tell the truth: name the REAL remaining count
 * when it is genuinely low, never a fabricated or rounded figure, and degrade to
 * the generic label when the count is unknown.
 */
describe("lowStockLabel — truthful count only", () => {
  it("names the real count when genuinely low", () => {
    expect(lowStockLabel(3)).toBe("Only 3 left");
    expect(lowStockLabel(9)).toBe("Only 9 left");
  });

  it("uses the singular for exactly one", () => {
    expect(lowStockLabel(1)).toBe("Only 1 left");
  });

  it("falls back to the generic label when the count is unknown", () => {
    expect(lowStockLabel(null)).toBe("Low Stock");
    expect(lowStockLabel(undefined)).toBe("Low Stock");
  });

  it("never claims a count that is not low (>= threshold) or non-positive", () => {
    expect(lowStockLabel(LOW_STOCK_THRESHOLD)).toBe("Low Stock");
    expect(lowStockLabel(50)).toBe("Low Stock");
    expect(lowStockLabel(0)).toBe("Low Stock");
    expect(lowStockLabel(-4)).toBe("Low Stock");
  });

  it("the count shown always matches the count that triggers the badge", () => {
    // For any stock the badge fires on, the label must name that exact number.
    for (let s = 1; s < LOW_STOCK_THRESHOLD; s++) {
      const badges = deriveBadges({ id: "x", price_cents: 1000, total_stock: s }, null);
      expect(badges).toContain("low_stock");
      expect(lowStockLabel(s)).toBe(s === 1 ? "Only 1 left" : `Only ${s} left`);
    }
  });
});

describe("badgeLabel — only low_stock carries a live count", () => {
  it("passes non-stock badges through unchanged", () => {
    expect(badgeLabel("best_seller", 3)).toBe("Popular this month");
    expect(badgeLabel("sale", 3)).toBe("Sale");
    expect(badgeLabel("new", 3)).toBe("New");
  });
  it("renders the count for low_stock", () => {
    expect(badgeLabel("low_stock", 2)).toBe("Only 2 left");
  });
});

describe("storefront projection carries badges + total_stock", () => {
  const mapper = readFileSync("src/components/store/useStorefrontData.ts", "utf8");
  it("normalizeProduct no longer strips the honest badges", () => {
    expect(mapper).toContain("badges: Array.isArray(p.badges) ? p.badges : null");
    expect(mapper).toContain("total_stock: typeof p.total_stock === \"number\" ? p.total_stock : null");
  });
  it("the grid card renders the truthful label, not the static one", () => {
    const card = readFileSync("src/components/store/Storefront.tsx", "utf8");
    expect(card).toContain("badgeLabel(primary, p.total_stock)");
  });
});
