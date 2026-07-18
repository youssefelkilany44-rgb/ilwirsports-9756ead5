import { describe, expect, it } from "vitest";
import { cleanImportedProductTitle, parseProductCopy } from "@/lib/store-product-copy";

describe("Store product copy", () => {
  it("turns supplier copy into scannable specs and features", () => {
    const parsed = parseProductCopy(`
Product Information:
Product Category: Sports kettle
Color: Orange, Brown
Capacity: 200ml
Material: Food grade silicone + PP
Product Feature
1. Stay hydrated anywhere with the adjustable wrist strap.
2. Lightweight for running and cycling.
`);

    expect(parsed.summary).toBe("");
    expect(parsed.specs).toEqual([
      { label: "Product Category", value: "Sports kettle" },
      { label: "Color", value: "Orange, Brown" },
      { label: "Capacity", value: "200ml" },
      { label: "Material", value: "Food grade silicone + PP" },
    ]);
    expect(parsed.features).toEqual([
      "Stay hydrated anywhere with the adjustable wrist strap.",
      "Lightweight for running and cycling.",
    ]);
  });

  it("preserves clean branded prose", () => {
    const text = "A lightweight training layer built for cool starts and hard finishes.";
    expect(parseProductCopy(text)).toMatchObject({
      summary: text,
      specs: [],
      features: [],
      hasStructuredContent: false,
    });
  });

  it("removes marketplace title prefixes without inventing a new title", () => {
    expect(cleanImportedProductTitle("ADD Outdoor Running Wrist Bottle")).toBe(
      "Outdoor Running Wrist Bottle",
    );
  });
});
