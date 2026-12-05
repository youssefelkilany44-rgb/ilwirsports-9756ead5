import { describe, expect, it } from "vitest";
import { getProductReviewCopy } from "@/lib/store/review-copy";

describe("getProductReviewCopy English fallback", () => {
  it("never returns a raw key when the translator misses", () => {
    const miss = (k: string) => k;
    const c = getProductReviewCopy({ product_type: "physical" } as never, miss);
    expect(c.modalTitle).toBe("How was your item?");
    expect(c.rateCta).toBe("Rate this item");
    expect(c.xpNote).toBe("Earn +10 XP on your first verified review");
  });
  it("English base works without a translator", () => {
    const c = getProductReviewCopy({ product_type: "physical" } as never);
    expect(c.modalTitle).toBe("How was your item?");
  });
});
