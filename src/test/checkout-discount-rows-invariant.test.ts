import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";
import { computeStoreOrderTotals } from "@/lib/store-pricing";
import type { MembershipTier } from "@/lib/membership-perks";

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
 * These tests encode the rendering rules of `SummaryRows` in Checkout.tsx:
 *   member row  → effectiveSource === "member" && percentDiscountCents > 0
 *   reward %row → effectiveSource === "reward" && percentDiscountCents > 0
 *   reward $row → rewardAmountAppliedCents > 0
 * and assert their sum equals the real product-side saving, for every
 * tier x reward-type combination.
 */

const TIERS: MembershipTier[] = ["free", "plus", "pro", "elite"];

/** Mirrors the exact render conditions in Checkout.tsx SummaryRows. */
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

describe("Checkout.tsx — static guards on the discount rows", () => {
  const src = readFileSync(
    resolve(__dirname, "../components/store/Checkout.tsx"),
    "utf8",
  );

  it("gates the member row on effectiveSource", () => {
    expect(src).toMatch(/effectiveSource === "member"/);
  });

  it("gates the reward percent row on effectiveSource", () => {
    expect(src).toMatch(/effectiveSource === "reward"/);
  });
});
