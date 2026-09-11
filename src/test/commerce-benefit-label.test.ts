import { describe, expect, it } from "vitest";
import { dominantBenefit, dominantBenefitLabelKey } from "@/lib/commerce-benefit-label";

const quote = (over: Partial<Record<"order_discounts" | "product_discounts" | "shipping_discounts", any[]>>) => ({
  order_discounts: [], product_discounts: [], shipping_discounts: [], ...over,
}) as any;

const d = (source: string, amount_cents: number) => ({ source, amount_cents, rule_id: `r-${source}` });

describe("commerce benefit naming authority", () => {
  it("names a member benefit as the member discount", () => {
    expect(dominantBenefitLabelKey(quote({ order_discounts: [d("member", 790)] }))).toBe("commerce.quote.member");
  });

  it("names a welcome benefit as the first-purchase discount, never as member pricing", () => {
    const key = dominantBenefitLabelKey(quote({ order_discounts: [d("welcome", 790)] }));
    expect(key).toBe("commerce.quote.welcome");
    expect(key).not.toBe("commerce.quote.member");
  });

  it("prefers the exclusive order benefit over product campaigns", () => {
    const result = dominantBenefit(
      quote({ order_discounts: [d("member", 500)], product_discounts: [d("volume", 900)] }),
    );
    expect(result?.source).toBe("member");
  });

  it("ignores zero-value rows and returns null when nothing applies", () => {
    expect(dominantBenefitLabelKey(quote({ order_discounts: [d("welcome", 0)] }))).toBeNull();
    expect(dominantBenefitLabelKey(null)).toBeNull();
  });
});
