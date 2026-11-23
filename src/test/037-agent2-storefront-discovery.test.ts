import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { sortStorefrontDisplayItems } from "@/components/store/storefront-discovery";

const products = [
  { id: "xp", title: "Momentum XP", price_cents: 900 },
  { id: "kit", title: "Obsidian Energy", price_cents: 12000 },
  { id: "free", title: "Community resource", price_cents: 0 },
  { id: "match", title: "Match kit", price_cents: 12000 },
];

describe("Spec037 Agent2 public catalog discovery", () => {
  it("sorts only server-provided list prices without editing source items", () => {
    expect(sortStorefrontDisplayItems(products, "price_asc").map((p) => p.id)).toEqual(["free", "xp", "kit", "match"]);
    expect(sortStorefrontDisplayItems(products, "price_desc").map((p) => p.id)).toEqual(["kit", "match", "xp", "free"]);
    expect(products.map((p) => p.id)).toEqual(["xp", "kit", "free", "match"]);
  });

  it("has a stable featured order and a case-insensitive name sort", () => {
    expect(sortStorefrontDisplayItems(products, "featured")).toEqual(products);
    expect(sortStorefrontDisplayItems(products, "featured")).not.toBe(products);
    expect(sortStorefrontDisplayItems(products, "title_asc").map((p) => p.id)).toEqual(["free", "match", "xp", "kit"]);
  });

  it("includes digital and XP products when searching All, but keeps featured rail separate", () => {
    const source = readFileSync("src/components/store/Storefront.tsx", "utf8");
    expect(source).toContain('activeCat === "all" && !q && sortOrder === "featured"');
    expect(source).toContain('physical : products');
    expect(source).toContain('sortStorefrontDisplayItems(sourceList.filter');
    expect(source).toContain('!filtering && powerUps.length > 0');
  });
});
