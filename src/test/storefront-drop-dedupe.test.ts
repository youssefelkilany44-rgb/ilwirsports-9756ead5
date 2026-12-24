import { describe, expect, it } from "vitest";
import { storefrontDropItems } from "@/components/store/storefront-discovery";

describe("storefrontDropItems", () => {
  const physical = [
    { id: "a", slug: "free-pdf" },
    { id: "b", slug: "5-in-1-football-set" },
    { id: "c", slug: "ilwir-obsidian-energy" },
  ];

  it("does not repeat the fallback hero product as a tile", () => {
    const drop = storefrontDropItems(physical, "c");
    expect(drop.map((p) => p.slug)).toEqual(["free-pdf", "5-in-1-football-set"]);
  });

  it("keeps every product when an authored hero is shown (heroId null)", () => {
    const drop = storefrontDropItems(physical, null);
    expect(drop.map((p) => p.slug)).toEqual([
      "free-pdf",
      "5-in-1-football-set",
      "ilwir-obsidian-energy",
    ]);
  });

  it("caps the rail at six tiles", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ id: `p${i}` }));
    expect(storefrontDropItems(many, "p0")).toHaveLength(6);
    expect(storefrontDropItems(many, "p0")[0].id).toBe("p1");
  });
});
