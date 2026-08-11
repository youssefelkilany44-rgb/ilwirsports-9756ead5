import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { type FeedItem, toGoogleXml, toMetaCsv, toTikTokCsv } from "@/lib/store-feed.server";

const base: FeedItem = {
  id: "product:variant",
  itemGroupId: "product",
  title: "ILWIR Training Hoodie · M · Obsidian",
  description: "A real training hoodie description.",
  link: "https://ilwirsports.app/product/training-hoodie",
  imageLink: "https://cdn.example.com/hoodie.jpg",
  additionalImages: [],
  availability: "in_stock",
  price: "149.00 MYR",
  condition: "new",
  brand: "ILWIR Sports",
  productType: "Apparel > Training > Hoodies",
  googleProductCategory: "Apparel & Accessories > Clothing > Outerwear",
  size: "M",
  color: "Obsidian",
  gender: "unisex",
  ageGroup: "adult",
  material: "Cotton blend",
};

describe("Store feed catalog truth", () => {
  it("never claims identifiers are absent unless an admin confirmed it", () => {
    const unknown = toGoogleXml([base]);
    expect(unknown).not.toContain("<g:identifier_exists>");
    expect(unknown).not.toContain("<g:mpn>");

    const confirmedNone = toGoogleXml([{ ...base, identifierExists: false }]);
    expect(confirmedNone).toContain("<g:identifier_exists>false</g:identifier_exists>");
  });

  it("emits manufacturer identifiers and apparel attributes without inventing them", () => {
    const xml = toGoogleXml([{ ...base, gtin: "1234567890123", mpn: "ILW-HOOD-OBS-M" }]);
    expect(xml).toContain("<g:gtin>1234567890123</g:gtin>");
    expect(xml).toContain("<g:mpn>ILW-HOOD-OBS-M</g:mpn>");
    expect(xml).toContain("<g:gender>unisex</g:gender>");
    expect(xml).toContain("<g:age_group>adult</g:age_group>");
    expect(xml).not.toContain("<g:identifier_exists>false</g:identifier_exists>");
  });

  it("maps category and apparel truth into Meta and TikTok CSVs", () => {
    const meta = toMetaCsv([base]);
    const tiktok = toTikTokCsv([base]);
    for (const csv of [meta, tiktok]) {
      expect(csv).toContain("google_product_category");
      expect(csv).toContain("age_group");
      expect(csv).toContain("material");
      expect(csv).toContain("Apparel & Accessories > Clothing > Outerwear");
      expect(csv).toContain("unisex");
      expect(csv).toContain("adult");
    }
  });

  it("never invents in-stock availability for a product without variants", () => {
    const source = readFileSync("src/lib/store-feed.server.ts", "utf8");
    expect(source).toContain('reason: "no variants with verified stock"');
    expect(source).not.toMatch(/else\s*\{[\s\S]*?availability:\s*"in_stock"/);
  });
});
