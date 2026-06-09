import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

describe("Sitemap registration", () => {
  it("registers sitemap-sports.xml in the sitemap index", () => {
    const idx = readFileSync("src/routes/sitemap[.]xml.ts", "utf-8");
    expect(idx).toContain("/sitemap-sports.xml");
  });
  it("registers sitemap-articles.xml in the sitemap index", () => {
    const idx = readFileSync("src/routes/sitemap[.]xml.ts", "utf-8");
    expect(idx).toContain("/sitemap-articles.xml");
  });
});
