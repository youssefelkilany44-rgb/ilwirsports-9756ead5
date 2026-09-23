import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { inspectPdpDocument, type PdpAuditDocument } from "@/lib/pdp-audit";

function previewDocument(
  overrides: Record<string, { clientWidth: number; scrollWidth: number } | null> = {},
  pageWidth = 375,
): PdpAuditDocument {
  return {
    documentElement: { scrollWidth: pageWidth },
    querySelector(selector) {
      return overrides[selector] === undefined
        ? { clientWidth: 300, scrollWidth: 300 }
        : overrides[selector];
    },
  };
}

describe("PDP preview evidence", () => {
  it("passes only when every required shopper-facing region is present and fits", () => {
    expect(inspectPdpDocument(previewDocument(), 375)).toEqual([]);
  });

  it("negative control: never passes a page that lacks the primary purchase action", () => {
    const problems = inspectPdpDocument(
      previewDocument({ "[data-testid='pdp-primary-cta']": null }),
      375,
    );

    expect(problems).toContain("Primary purchase action is missing");
  });

  it("reports page and region overflow with the measured dimensions", () => {
    const problems = inspectPdpDocument(
      previewDocument(
        {
          "[data-testid='pdp-faq']": { clientWidth: 300, scrollWidth: 302 },
        },
        377,
      ),
      375,
    );

    expect(problems).toContain("Horizontal scroll: 377px > 375px");
    expect(problems).toContain("FAQ region clips horizontally");
  });

  it("wires every inspected region to a real PDP element", () => {
    const productDetail = fs.readFileSync("src/components/store/ProductDetail.tsx", "utf8");
    const checker = fs.readFileSync("src/routes/admin.store.pdp-check.tsx", "utf8");

    for (const testId of [
      "pdp-success",
      "pdp-effective-price",
      "pdp-price",
      "pdp-sticky-price",
      "pdp-primary-cta",
      "pdp-reviews",
      "pdp-faq",
      "pdp-trust",
    ]) {
      expect(productDetail).toContain(`data-testid=\"${testId}\"`);
    }
    expect(checker).toContain("inspectPdpDocument(doc, width)");
  });
});
