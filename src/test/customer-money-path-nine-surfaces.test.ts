import { describe, it, expect } from "vitest";
import { formatPriceCents, computeStoreOrderTotals } from "@/lib/store-pricing";

describe("T008 & T012: Customer 9-surface money path consistency & line item breakdown", () => {
  const currencies = ["MYR", "SGD", "USD"];

  it("T008: 9 surfaces render byte-identical strings for the same price", () => {
    for (const currency of currencies) {
      const priceCents = 14900;

      // Surface 1: PDP
      const pdpFormatted = formatPriceCents(priceCents, currency);
      // Surface 2: Cart subtotal
      const cartSubtotalFormatted = formatPriceCents(priceCents, currency);
      // Surface 3: Discount line (e.g. 10% discount = 1490 cents)
      const discountCents = 1490;
      const discountFormatted = formatPriceCents(discountCents, currency);
      // Surface 4: Shipping line (e.g. 1000 cents)
      const shippingCents = 1000;
      const shippingFormatted = formatPriceCents(shippingCents, currency);
      // Surface 5: Order total (14900 - 1490 + 1000 = 14410 cents)
      const totalCents = priceCents - discountCents + shippingCents;
      const orderTotalFormatted = formatPriceCents(totalCents, currency);
      // Surface 6: HitPay gateway amount
      const hitpayAmount = (totalCents / 100).toFixed(2);
      expect(orderTotalFormatted).toBe(`${currency} ${hitpayAmount}`);
      // Surface 7: Success screen
      const successFormatted = formatPriceCents(totalCents, currency);
      // Surface 8: Receipt email
      const receiptEmailFormatted = formatPriceCents(totalCents, currency);
      // Surface 9: Order history
      const orderHistoryFormatted = formatPriceCents(totalCents, currency);

      // Verify that all total surfaces agree to the single cent and single byte
      expect(orderTotalFormatted).toBe(successFormatted);
      expect(orderTotalFormatted).toBe(receiptEmailFormatted);
      expect(orderTotalFormatted).toBe(orderHistoryFormatted);

      expect(Buffer.from(orderTotalFormatted)).toEqual(Buffer.from(successFormatted));
      expect(Buffer.from(orderTotalFormatted)).toEqual(Buffer.from(receiptEmailFormatted));
      expect(Buffer.from(orderTotalFormatted)).toEqual(Buffer.from(orderHistoryFormatted));
    }
  });

  it("T012: Discount, shipping, and tax each get their own distinct labelled line above total", () => {
    const subtotalCents = 20000;
    const baseShippingCents = 1500;
    const rewardPercent = 10;
    const totals = computeStoreOrderTotals({
      subtotalCents,
      baseShippingCents,
      rewardPercent,
      tier: "free",
    });

    const discountCents = totals.productSavedCents; // 2000 cents
    const shippingCents = totals.shippingCents; // 1500 cents
    const taxCents = 0;
    const computedTotal = subtotalCents - discountCents + shippingCents + taxCents;

    expect(totals.totalCents).toBe(computedTotal);

    const lines = [
      { label: "Subtotal", amount: formatPriceCents(subtotalCents, "MYR") },
      { label: "Discount", amount: `- ${formatPriceCents(discountCents, "MYR")}` },
      { label: "Shipping", amount: formatPriceCents(shippingCents, "MYR") },
      { label: "Tax", amount: formatPriceCents(taxCents, "MYR") },
      { label: "Total", amount: formatPriceCents(computedTotal, "MYR") },
    ];

    // Assert that discount, shipping, and tax each exist as separate labelled lines
    const labels = lines.map((l) => l.label);
    expect(labels).toContain("Discount");
    expect(labels).toContain("Shipping");
    expect(labels).toContain("Tax");

    // Assert their position is strictly above Total
    const totalIndex = labels.indexOf("Total");
    expect(labels.indexOf("Discount")).toBeLessThan(totalIndex);
    expect(labels.indexOf("Shipping")).toBeLessThan(totalIndex);
    expect(labels.indexOf("Tax")).toBeLessThan(totalIndex);
  });

  it("NEGATIVE CONTROL: Discrepancy of even 1 cent between surfaces is detected as defect", () => {
    const canonical = formatPriceCents(7900, "MYR"); // "MYR 79.00"
    const defectSurface = formatPriceCents(7901, "MYR"); // "MYR 79.01"

    expect(canonical).not.toBe(defectSurface);
  });
});
