// 021 T018 / FR-007 — every public PRODUCT surface excludes QA fixtures.
// Covers the upsell card and the AI-crawler text route, which the shared reader
// does not reach because they query the view directly.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isPublicCatalogueEligible } from "@/lib/store-public-catalogue.server";

const ROOT = join(__dirname, "..", "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

describe("021 T018 product surfaces outside the shared reader", () => {
  it("the upsell card is gated by the shared predicate before it renders", () => {
    const src = read("src/components/store/ProductDetail.tsx");
    expect(src).toContain("isPublicCatalogueEligible(seo)");
  });

  it("the llms.txt product list is filtered before it is serialized", () => {
    const src = read("src/routes/llms[.]txt.ts");
    expect(src).toContain("const eligibleProducts = (products ?? []).filter(isPublicCatalogueEligible);");
    // The serializer must read the filtered list, not the raw query result.
    expect(src).toContain("const productLines = eligibleProducts.flatMap");
    expect(src).not.toMatch(/const productLines = \(products \?\? \[\]\)\.flatMap/);
  });

  it("the guard itself refuses both fixtures a visitor could otherwise reach", () => {
    expect(isPublicCatalogueEligible({ slug: "qa-free-dua-card" })).toBe(false);
    expect(isPublicCatalogueEligible({ slug: "qa-ramadan-training-plan" })).toBe(false);
  });

  it("the diagnostic schema probe is intentionally left reading the public view", () => {
    // schema-smoke is an operator probe that verifies the grant, not a buyer path.
    const src = read("src/routes/api/public/schema-smoke.ts");
    expect(src).toContain('from("store_public_products")');
  });
});
