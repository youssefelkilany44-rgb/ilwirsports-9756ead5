/**
 * Add-to-cart failures must reach the shopper.
 *
 * The cart server function refuses stock-short adds with real copy
 * ("Only 2 left in stock."). Before this guard, that refusal propagated out of
 * `useAddToCartFlow` as a rejected promise which every call site discarded, so
 * the shopper tapped "+" and saw nothing at all — the classic "dead control"
 * that only shows up once a real person tries to buy.
 *
 * `addToCartErrorMessage` is the pure decision of what to SHOW. It is extracted
 * precisely so it can be tested without rendering a React tree.
 */
import { describe, expect, it } from "vitest";
import { addToCartErrorMessage } from "@/components/store/useAddToCartFlow";

describe("addToCartErrorMessage", () => {
  it("passes through shopper-facing server copy verbatim", () => {
    // This copy is the whole reason the gate exists — losing it would turn a
    // clear refusal back into a mystery.
    expect(addToCartErrorMessage(new Error("This item is out of stock."))).toBe(
      "This item is out of stock.",
    );
    expect(addToCartErrorMessage(new Error("Only 2 left in stock."))).toBe("Only 2 left in stock.");
  });

  it("strips a leading 'Error:' prefix so the sentence reads naturally", () => {
    expect(addToCartErrorMessage(new Error("Error: Only 1 left in stock."))).toBe(
      "Only 1 left in stock.",
    );
  });

  it("never leaks an internal error code to the shopper", () => {
    // SCREAMING_SNAKE codes are diagnostics, not sentences.
    const shown = addToCartErrorMessage(new Error("CART_SHIPPING_UNAVAILABLE:no rate for region"));
    expect(shown).not.toContain("CART_SHIPPING_UNAVAILABLE");
    expect(shown).toBe("Could not add this item to your bag. Please try again.");
  });

  it("falls back for empty, non-Error and unknown throws", () => {
    const fallback = "Could not add this item to your bag. Please try again.";
    expect(addToCartErrorMessage(new Error(""))).toBe(fallback);
    expect(addToCartErrorMessage("")).toBe(fallback);
    expect(addToCartErrorMessage(undefined)).toBe(fallback);
    expect(addToCartErrorMessage(null)).toBe(fallback);
    expect(addToCartErrorMessage({ nope: true })).toBe(fallback);
    expect(addToCartErrorMessage(new Error("   "))).toBe(fallback);
  });

  it("handles a plain string throw as a shopper message", () => {
    expect(addToCartErrorMessage("Only 3 left in stock.")).toBe("Only 3 left in stock.");
  });

  it("is a pure function — same input, same output, no throw", () => {
    const weird = [Symbol("x"), 42, [], () => {}];
    for (const value of weird) {
      expect(() => addToCartErrorMessage(value)).not.toThrow();
      expect(addToCartErrorMessage(value)).toBe(addToCartErrorMessage(value));
    }
  });
});
