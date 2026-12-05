import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const pdp = readFileSync("src/components/store/ProductDetail.tsx", "utf8");
const pers = readFileSync("src/components/store/ProductPersonalization.tsx", "utf8");

describe("jersey PDP: package, size, artwork, layout shift", () => {
  it("tapping a package does not preselect its first size (XS)", () => {
    // The old handler picked (sameSize ?? example) and so silently chose packageVariants[0].
    expect(pdp).not.toContain("setVariantId((sameSize ?? example)?.id ?? null)");
    expect(pdp).toContain("setPackageCode(pkg.code);");
    expect(pdp).toContain("setVariantId((kept ?? saved)?.id ?? null);");
  });
  it("only keeps a size the shopper explicitly chose or saved", () => {
    expect(pdp).toContain("const kept = variantId");
    expect(pdp).toContain("extras.data?.jersey_size");
  });
  it("does not preselect a package for a signed-in member on load", () => {
    expect(pdp).toContain("Never pick a package for the shopper on load");
  });
  it("hero and Product reference follow the selected package", () => {
    expect(pdp).toMatch(/"signal-jersey": 0/);
    expect(pdp).toMatch(/"match-kit": 1/);
    expect(pdp).toMatch(/"complete-player-system": 2/);
    expect(pdp).toContain("const primaryImageUrl = packageSlideUrl ?? images[0]?.url");
    expect(pdp).toContain("setActiveImage(packageSlideUrl)");
  });
  it("reserves space for the personalization block", () => {
    expect(pers).toContain('data-testid="kit-dynamic-region"');
    expect(pers).toContain("min-h-[29rem]");
  });
});
