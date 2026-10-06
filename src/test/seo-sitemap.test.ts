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
  it("registers the public venue sitemap", () => {
    const idx = readFileSync("src/routes/sitemap[.]xml.ts", "utf-8");
    expect(idx).toContain("/sitemap-venues.xml");
    const venueMap = readFileSync("src/routes/sitemap-venues[.]xml.ts", "utf-8");
    expect(venueMap).toContain('.eq("is_active", true)');
    expect(venueMap).toContain('.eq("is_private", false)');
  });

  it("includes Store and the public Deen hub but excludes the private profile", () => {
    const shared = readFileSync("src/lib/sitemap-shared.ts", "utf-8");
    expect(shared).toContain('{ path: "/store"');
    expect(shared).not.toContain('{ path: "/profile"');
    // FR-016-33: /deen is public (library + FAQ only); worship data stays private.
    expect(shared).toContain('{ path: "/deen"');
  });
});
