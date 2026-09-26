import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect, vi, afterEach } from "vitest";
import { createElement } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { CommerceQuoteSummary } from "@/components/store/CommerceQuoteSummary";
import { calculateCommerceQuote } from "@/lib/commerce-quote";
import { BENEFIT_LABEL_KEYS } from "@/lib/commerce-benefit-label";
import { computeStoreOrderTotals } from "@/lib/store-pricing";
import type { MembershipTier } from "@/lib/membership-perks";

vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
afterEach(cleanup);

/**
 * REGRESSION LOCK for the "two discount rows, Total subtracts one" bug.
 *
 * The pricing MATH was already well covered. What was never covered is the
 * invariant the bug actually violated: **every discount row the checkout
 * summary renders must correspond to money genuinely removed from the total.**
 * A member who applied a reward code saw the member row AND the reward row for
 * the same saving, while the Total only subtracted it once — page math visibly
 * contradicting the Total is a checkout-abandonment bug.
 *
 * The legacy arithmetic matrix below remains covered. Both checkout sources
 * now render CommerceQuoteSummary; mounted assertions below cover that owner.
 * Historical SummaryRows rules:
 *   member row  → effectiveSource === "member" && percentDiscountCents > 0
 *   reward %row → effectiveSource === "reward" && percentDiscountCents > 0
 *   reward $row → rewardAmountAppliedCents > 0
 * and assert their sum equals the real product-side saving, for every
 * tier x reward-type combination.
 */

const TIERS: MembershipTier[] = ["free", "plus", "pro", "elite"];

/** Legacy pricing-helper regression; not the current checkout renderer. */
function renderedDiscountRows(totals: ReturnType<typeof computeStoreOrderTotals>) {
  const rows: Array<{ kind: string; cents: number }> = [];
  if (totals.effectiveSource === "member" && totals.percentDiscountCents > 0) {
    rows.push({ kind: "member", cents: totals.percentDiscountCents });
  }
  if (totals.effectiveSource === "reward" && totals.percentDiscountCents > 0) {
    rows.push({ kind: "reward_pct", cents: totals.percentDiscountCents });
  }
  if (totals.rewardAmountAppliedCents > 0) {
    rows.push({ kind: "reward_amt", cents: totals.rewardAmountAppliedCents });
  }
  return rows;
}

describe("checkout discount rows — what is shown is what is subtracted", () => {
  const rewardCases = [
    { name: "no code", rewardPercent: 0, rewardAmountCents: 0, rewardFreeShipping: false },
    { name: "5% code", rewardPercent: 5, rewardAmountCents: 0, rewardFreeShipping: false },
    { name: "10% code", rewardPercent: 10, rewardAmountCents: 0, rewardFreeShipping: false },
    { name: "20% code", rewardPercent: 20, rewardAmountCents: 0, rewardFreeShipping: false },
    { name: "RM20 amount code", rewardPercent: 0, rewardAmountCents: 2000, rewardFreeShipping: false },
    { name: "free-shipping code", rewardPercent: 0, rewardAmountCents: 0, rewardFreeShipping: true },
  ];

  for (const tier of TIERS) {
    for (const rc of rewardCases) {
      it(`${tier} + ${rc.name}: rows sum to the real product saving`, () => {
        const totals = computeStoreOrderTotals({
          subtotalCents: 14900,
          baseShippingCents: 1000,
          tier,
          rewardPercent: rc.rewardPercent,
          rewardAmountCents: rc.rewardAmountCents,
          rewardFreeShipping: rc.rewardFreeShipping,
        });
        const rows = renderedDiscountRows(totals);
        const shown = rows.reduce((n, r) => n + r.cents, 0);

        // The headline invariant: displayed savings === actual savings.
        expect(shown).toBe(totals.productSavedCents);

        // And the total must equal subtotal - savings + shipping, exactly.
        expect(totals.totalCents).toBe(
          totals.fixedSubtotalCents - totals.productSavedCents + totals.shippingCents,
        );
      });

      it(`${tier} + ${rc.name}: never renders two percent rows`, () => {
        const totals = computeStoreOrderTotals({
          subtotalCents: 14900,
          baseShippingCents: 1000,
          tier,
          rewardPercent: rc.rewardPercent,
          rewardAmountCents: rc.rewardAmountCents,
          rewardFreeShipping: rc.rewardFreeShipping,
        });
        const pctRows = renderedDiscountRows(totals).filter((r) => r.kind !== "reward_amt");
        expect(pctRows.length).toBeLessThanOrEqual(1);
      });
    }
  }

  it("REPORTED CASE: Pro member applying a 5% code shows exactly ONE 5% row", () => {
    const totals = computeStoreOrderTotals({
      subtotalCents: 14900,
      baseShippingCents: 1000,
      tier: "pro",
      rewardPercent: 5,
    });
    const rows = renderedDiscountRows(totals);
    expect(rows).toHaveLength(1);
    // Member ties the code, so the member row wins the label.
    expect(rows[0].kind).toBe("member");
    expect(totals.effectivePct).toBe(5);
  });

  it("REPORTED CASE: Elite member applying a weaker code still shows ONE row", () => {
    const totals = computeStoreOrderTotals({
      subtotalCents: 14900,
      baseShippingCents: 1000,
      tier: "elite",
      rewardPercent: 5,
    });
    const rows = renderedDiscountRows(totals);
    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe("member");
    expect(totals.effectivePct).toBe(10); // the better of the two, never 15
  });

  it("a stronger code beats the member perk and is labelled as the reward", () => {
    const totals = computeStoreOrderTotals({
      subtotalCents: 14900,
      baseShippingCents: 1000,
      tier: "pro",
      rewardPercent: 20,
    });
    const rows = renderedDiscountRows(totals);
    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe("reward_pct");
    expect(totals.effectivePct).toBe(20);
  });

  it("an amount code excludes the member percent, so no member row appears", () => {
    const totals = computeStoreOrderTotals({
      subtotalCents: 14900,
      baseShippingCents: 1000,
      tier: "elite",
      rewardAmountCents: 2000,
    });
    const rows = renderedDiscountRows(totals);
    expect(rows.map((r) => r.kind)).toEqual(["reward_amt"]);
    expect(totals.memberPct).toBe(0);
  });
});

describe("Checkout.tsx uses server-resolved discount rows", () => {
  const src = readFileSync(
    resolve(__dirname, "../components/store/Checkout.tsx"),
    "utf8",
  );

  it("uses the shared quote renderer without a second client pricing path", () => {
    expect(src.includes("<CommerceQuoteSummary quote={quoteQuery.data}")).toBe(true);
    expect(src.includes("computeStoreOrderTotals")).toBe(false);
  });

  it.each([false, true])("renders exactly the winning discount and authoritative total (promo=%s)", (promo) => {
    const quote = { ...calculateCommerceQuote({
      lines: [{ variant_id: "kit-L", product_id: "kit", product_kind: "physical",
        quantity: 1, unit_price_cents: 10000, currency: "MYR", preorder: false }],
      membership: { tier: "pro", welcome_eligible: false }, product_rules: [],
      shipping: { region: "MY", rate_cents: 1000, free_above_cents: 25000, currency: "MYR" },
      ...(promo ? { promo: { id: "PROMO10", kind: "percent" as const, value: 10 } } : {}),
      tax_cents: 0,
    }), quote_hash: "a".repeat(64) };
    const { container } = render(createElement(CommerceQuoteSummary, { quote }));
    const savingRows = [...container.querySelectorAll("dd")].filter((el) => el.textContent?.startsWith("-"));
    expect(savingRows).toHaveLength(1);
    expect(quote.order_discounts).toHaveLength(1);
    expect(screen.getByText(BENEFIT_LABEL_KEYS[quote.order_discounts[0].source])).toBeTruthy();
    expect(Number(savingRows[0].textContent!.replace(/[^\d.]/g, "")) * 100)
      .toBe(quote.order_discounts[0].amount_cents);
    expect(Number(screen.getByTestId("commerce-grand-total").textContent!.replace(/[^\d.]/g, "")) * 100)
      .toBe(quote.grand_total_cents);
    expect(quote.grand_total_cents).toBe(promo ? 10000 : 10500);
  });
});
