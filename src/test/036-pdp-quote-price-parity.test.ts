import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolvePdpPricePresentation } from "@/lib/pdp-price-presentation";

const source = readFileSync(
  join(process.cwd(), "src/components/store/ProductDetail.tsx"), "utf8",
);

describe("Spec 036: selected kit and sticky price use verified commerce quotes", () => {
  it("uses the regular price while the async quote/personalization is pending", () => {
    expect(resolvePdpPricePresentation(11000, null, 1)).toEqual({
      unitPriceCents: 11000,
      regularUnitCents: 11000,
      savedUnitCents: 0,
      source: "catalog",
    });
  });

  it("shows the same server-confirmed 5% Pro saving in the selected card and bar", () => {
    expect(resolvePdpPricePresentation(11000, {
      base_subtotal_cents: 11000,
      merchandise_total_cents: 10450,
    }, 1)).toEqual({
      unitPriceCents: 10450,
      regularUnitCents: 11000,
      savedUnitCents: 550,
      source: "server_quote",
    });
  });

  it("does not assume the benefit source: XP, reward, first order and membership all use quote total", () => {
    const quote = { base_subtotal_cents: 11000, merchandise_total_cents: 9900 };
    expect(resolvePdpPricePresentation(11000, quote, 1)).toMatchObject({
      unitPriceCents: 9900, savedUnitCents: 1100, source: "server_quote",
    });
  });

  it("works for bundles of two without mistaking line total for a unit price", () => {
    expect(resolvePdpPricePresentation(11000, {
      base_subtotal_cents: 22000, merchandise_total_cents: 20900,
    }, 2)).toMatchObject({
      unitPriceCents: 10450, regularUnitCents: 11000,
    });
  });

  it("unselected kits stay at a truthful catalog amount, not a guessed member teaser", () => {
    expect(resolvePdpPricePresentation(7500, null, 1).unitPriceCents).toBe(7500);
    expect(resolvePdpPricePresentation(3500, null, 1).savedUnitCents).toBe(0);
  });

  it("fails safely on malformed quote or quantity, never displaying NaN/negative prices", () => {
    const malformed = { base_subtotal_cents: 11000, merchandise_total_cents: NaN };
    expect(resolvePdpPricePresentation(11000, malformed, 1).source).toBe("catalog");
    expect(resolvePdpPricePresentation(11000, malformed, 0).unitPriceCents).toBe(11000);
    expect(resolvePdpPricePresentation(11000, null, -2).unitPriceCents).toBe(11000);
  });

  it("guards against currency/variant/quantity/personalization mismatch before passing a quote", () => {
    expect(source).toContain("purchasedQuoteLines[0]?.variant_id === quoteVariantId");
    expect(source).toContain("purchasedQuoteLines[0]?.quantity === quoteQty");
    expect(source).toContain("quoteCustomizationMatches(");
    expect(source).toContain("effectiveQuote.data.currency?.toUpperCase()");
  });

  it("all PDP price surfaces use the selected server-authoritative price presentation", () => {
    expect(source).not.toContain("<MemberPrice");
    expect(source).toContain("selectedPricePresentation = resolvePdpPricePresentation(price, quoted, quoteQty)");
    expect(source).toContain("const kitPrice = active");
    expect(source).toContain(": resolvePdpPricePresentation(example?.price_cents ?? product.price_cents, null, 1)");
    expect(source).toContain("data-testid={`pdp-kit-price-${pkg.code}`}");
    expect(source).toContain("formatPriceCents(payableGoodsCents, product.currency)");
    expect(source).toContain("data-testid=\"pdp-sticky-price\"");
    expect(source).toContain("data-price-source={kitPrice.source}");
  });
});
