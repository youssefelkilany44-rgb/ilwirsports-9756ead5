import { describe, expect, it } from "vitest";
import { readQuantityBreakTiers, resolveQuantityBreaks } from "@/lib/store/quantity-breaks";

const VARIANTS = [
  { id: "v1", sku: "MDK-1", price_cents: 3900 },
  { id: "v2", sku: "MDK-2", price_cents: 6900 },
  { id: "v3", sku: "MDK-3", price_cents: 9900 },
];

const META = {
  quantity_breaks: {
    tiers: [
      { sku: "MDK-1", qty: 1 },
      { sku: "MDK-2", qty: 2, badge: "Most popular" },
      { sku: "MDK-3", qty: 3 },
    ],
  },
};

describe("quantity-break tiers", () => {
  it("resolves tiers against variants with real per-piece math and savings", () => {
    const tiers = resolveQuantityBreaks(META, VARIANTS, 3900)!;
    expect(tiers.map((t) => [t.qty, t.variantId, t.priceCents, t.eachCents, t.saveCents])).toEqual([
      [1, "v1", 3900, 3900, 0],
      [2, "v2", 6900, 3450, 900],
      [3, "v3", 9900, 3300, 1800],
    ]);
    expect(tiers[1].badge).toBe("Most popular");
  });

  it("never invents a saving the prices do not contain", () => {
    const flat = resolveQuantityBreaks(META, VARIANTS.map((v) => ({ ...v, price_cents: 3900 * Number(v.sku.slice(-1)) })), 3900)!;
    expect(flat.every((t) => t.saveCents === 0)).toBe(true);
  });

  it("rejects ladders that do not resolve to real variants", () => {
    expect(resolveQuantityBreaks(META, VARIANTS.slice(0, 2), 3900)).toBeNull();
    expect(resolveQuantityBreaks({ quantity_breaks: { tiers: [{ sku: "X", qty: 1 }] } }, VARIANTS, 3900)).toBeNull();
    expect(
      resolveQuantityBreaks(
        { quantity_breaks: { tiers: [{ sku: "MDK-1", qty: 1 }, { sku: "MDK-2", qty: 1 }] } },
        VARIANTS,
        3900,
      ),
    ).toBeNull();
    expect(readQuantityBreakTiers({})).toBeNull();
    expect(readQuantityBreakTiers(null)).toBeNull();
  });
});
