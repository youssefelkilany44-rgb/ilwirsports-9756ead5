import { describe, expect, it } from "vitest";
import { normalizeApifyItem } from "@/lib/product-import.functions";

describe("Apify dataset import truth", () => {
  it("keeps an absent source title absent instead of inventing one", () => {
    const item = normalizeApifyItem({
      price: 39,
      currency: "MYR",
      images: ["https://cdn.example/item.jpg"],
    });

    expect(item.title).toBeNull();
    expect(item.price_cents).toBe(3900);
    expect(item.images).toEqual(["https://cdn.example/item.jpg"]);
  });

  it("preserves a verified source title", () => {
    expect(normalizeApifyItem({ name: "Training Tee" }).title).toBe("Training Tee");
  });
});
