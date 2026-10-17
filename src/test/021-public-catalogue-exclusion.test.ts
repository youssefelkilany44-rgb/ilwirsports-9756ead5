// 021 T018 / FR-007 — QA fixtures are invisible to every public reader.
// The deny-list is exact-slug and evidence-backed; a prefix heuristic could hide
// a real product, so none is used.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  PUBLIC_CATALOGUE_EXCLUDED_SLUGS,
  isPublicCatalogueEligible,
  readPublicProductRows,
} from "@/lib/store-public-catalogue.server";

const ROOT = join(__dirname, "..", "..");

describe("021 T018 public catalogue eligibility", () => {
  it("excludes exactly the two QA fixtures found active in the D5 live read", () => {
    expect([...PUBLIC_CATALOGUE_EXCLUDED_SLUGS].sort()).toEqual([
      "qa-free-dua-card",
      "qa-ramadan-training-plan",
    ]);
  });

  it("is an exact slug match, never a prefix or substring rule", () => {
    expect(isPublicCatalogueEligible({ slug: "qa-free-dua-card" })).toBe(false);
    expect(isPublicCatalogueEligible({ slug: " QA-Free-Dua-Card " })).toBe(false);
    // Near-misses must stay visible: these could be real owner products.
    for (const slug of ["qa-free-dua-card-2", "qa-dua-card", "dua-card", "qa-ramadan-plan", "quality-dua-card"]) {
      expect(isPublicCatalogueEligible({ slug }), slug).toBe(true);
    }
    expect(isPublicCatalogueEligible({ slug: "jersey-home" })).toBe(true);
    expect(isPublicCatalogueEligible(null)).toBe(false);
  });

  it("filters rows inside the shared reader, so every caller inherits it", async () => {
    const rows = await readPublicProductRows(async () => ({
      data: [
        { id: "1", slug: "jersey-home" },
        { id: "2", slug: "qa-free-dua-card" },
        { id: "3", slug: "qa-ramadan-training-plan" },
      ],
      error: null,
    }) as never);
    expect(rows.map((row) => row.slug)).toEqual(["jersey-home"]);
  });

  it("home rails and the product sitemap both use the guard", () => {
    expect(readFileSync(join(ROOT, "src/lib/home.functions.ts"), "utf8")).toContain(
      ".filter(isPublicCatalogueEligible)",
    );
    expect(readFileSync(join(ROOT, "src/routes/sitemap-products[.]xml.ts"), "utf8")).toContain(
      ".filter(isPublicCatalogueEligible)",
    );
  });

  it("the public store readers all go through the shared reader", () => {
    const src = readFileSync(join(ROOT, "src/lib/store.functions.ts"), "utf8");
    expect(src).toContain("readPublicProductRows");
    expect(src).toContain("PUBLIC_PRODUCTS_VIEW");
    // Every catalogue list/detail read is built on the public view, not the raw table.
    const rawReads = [...src.matchAll(/\.from\("products"\)/g)].length;
    const viewReads = [...src.matchAll(/\.from\(PUBLIC_PRODUCTS_VIEW\)/g)].length;
    expect(viewReads).toBeGreaterThanOrEqual(3);
    // The single raw read is the service-role founding-campaign lookup by fixed slug.
    expect(rawReads).toBeLessThanOrEqual(1);
  });
});
