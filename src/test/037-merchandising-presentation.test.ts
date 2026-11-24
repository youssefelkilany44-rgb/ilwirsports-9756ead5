import { describe, expect, it } from "vitest";
import { authoredProductBenefits, factualProductBenefits, readableProductParagraphs, authoredProductPillars, purchaseJourney, kindDisplayLabel, PRODUCT_MEDIA_GUIDANCE } from "@/lib/store/merchandising-presentation";

describe("Spec037 A32–A48 product presentation authority", () => {
  it("shows real digital metadata without copying apparel benefits", () => {
    const meta = { dua_count: 25, page_count: 30, levels: ["Starter", "Master"], asset_format: "application/pdf" };
    const facts = factualProductBenefits({ product_kind: "digital_download", metadata: meta });
    expect(facts).toHaveLength(4);
    expect(facts).toContain("30 pages");
    expect(facts).toContain("Digital PDF");
    expect(factualProductBenefits({ product_kind: "physical", metadata: meta })).toEqual([]);
    expect(factualProductBenefits({ product_kind: "digital_download", metadata: { benefits: ["Authored benefit"] } })).toEqual(["Authored benefit"]);
  });
  it("splits long prose without losing the author’s text", () => {
    const text = Array.from({ length: 7 }, (_, i) => "This is a factual product sentence number " + i + ".").join(" ");
    const paragraphs = readableProductParagraphs(text);
    expect(paragraphs.length).toBeGreaterThan(1);
    expect(paragraphs.join(" ")).toBe(text);
  });
  it("uses one 4:5 master across products, without invented resolution", () => {
    expect(PRODUCT_MEDIA_GUIDANCE.master).toEqual({ width: 1600, height: 2000, aspect: "4:5" });
    expect(PRODUCT_MEDIA_GUIDANCE.gallery).toContain("do not crop");
  });
  it("never inherits jersey benefits when no product facts are authored", () => {
    expect(authoredProductBenefits(null)).toEqual([]);
    expect(authoredProductBenefits({ benefits: ["25 duas", "30 pages", " ", null, "25 duas"] })).toEqual(["25 duas", "30 pages"]);
  });
  it("preserves only authored canonical pillars", () => {
    expect(authoredProductPillars({ iman: "Learn with intention", workrate: " ", excellence: "Fabricated" })).toEqual({ iman: "Learn with intention" });
    expect(authoredProductPillars(undefined)).toEqual({});
  });
  it("uses free digital claim instructions without payment or shipping requirements", () => {
    const steps = purchaseJourney({ product_kind: "digital_download", billing_model: "free" });
    expect(steps[0].description).toContain("No payment is required");
    expect(steps[2].description).toContain("library");
    expect(JSON.stringify(steps)).not.toMatch(/jersey|package|shipping/i);
  });
  it("separates paid digital, physical, power-up and external paths", () => {
    expect(purchaseJourney({ product_kind: "digital_download", billing_model: "one_time" })[1].description).toContain("payment is confirmed");
    expect(purchaseJourney({ product_kind: "physical" }, true)[0].title).toContain("package");
    expect(purchaseJourney({ product_kind: "physical" }, false)[0].title).toBe("Choose your item");
    expect(purchaseJourney({ product_kind: "power_up" })[0].description).toContain("multiplier");
    expect(purchaseJourney({ product_kind: "external_link" })).toHaveLength(1);
    expect(purchaseJourney({ product_kind: "unsupported" })[0].title).toBe("Review the item");
  });
  it("uses readable category labels rather than leaked translation keys", () => {
    expect(kindDisplayLabel("digital_download")).toBe("Digital download");
    expect(kindDisplayLabel("external_link")).toBe("External offer");
    expect(kindDisplayLabel("unknown")).toBeNull();
  });
});
