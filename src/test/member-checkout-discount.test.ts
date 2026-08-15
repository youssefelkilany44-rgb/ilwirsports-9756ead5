import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

type Tier = "free" | "plus" | "pro" | "elite";

function price(input: {
  tier: Tier;
  guest?: boolean;
  subtotal: number;
  bundle?: number;
  signup?: number;
  volume?: number;
  rewardPercent?: number;
  shipping: number;
}) {
  const memberPercent = input.guest
    ? 0
    : input.tier === "elite"
      ? 10
      : input.tier === "pro"
        ? 5
        : 0;
  const rewardPercent = Math.max(0, input.rewardPercent ?? 0);
  const fixedSubtotal = Math.max(
    0,
    input.subtotal - (input.bundle ?? 0) - (input.signup ?? 0) - (input.volume ?? 0),
  );
  const effectivePercent = Math.max(memberPercent, rewardPercent);
  const discountCents = Math.round((fixedSubtotal * effectivePercent) / 100);
  const memberDiscountCents =
    memberPercent > rewardPercent ? Math.round((fixedSubtotal * memberPercent) / 100) : 0;
  const memberShippingDiscountCents = input.tier === "elite" ? input.shipping : 0;
  const shippingCents = input.shipping - memberShippingDiscountCents;

  return {
    discountCents,
    memberDiscountCents,
    memberShippingDiscountCents,
    totalCents: Math.max(0, fixedSubtotal - discountCents) + shippingCents,
  };
}

describe("member checkout discount math", () => {
  it("applies Pro 5% after fixed discounts to products only", () => {
    expect(
      price({
        tier: "pro",
        subtotal: 10_000,
        bundle: 500,
        signup: 500,
        volume: 1_000,
        shipping: 1_000,
      }),
    ).toEqual({
      discountCents: 400,
      memberDiscountCents: 400,
      memberShippingDiscountCents: 0,
      totalCents: 8_600,
    });
  });

  it("applies Elite 10% and removes the original shipping charge", () => {
    expect(price({ tier: "elite", subtotal: 10_000, shipping: 1_000 })).toEqual({
      discountCents: 1_000,
      memberDiscountCents: 1_000,
      memberShippingDiscountCents: 1_000,
      totalCents: 9_000,
    });
  });

  it("uses GREATEST(member, reward), never an additive percentage", () => {
    expect(price({ tier: "pro", subtotal: 10_000, rewardPercent: 10, shipping: 1_000 })).toEqual({
      discountCents: 1_000,
      memberDiscountCents: 0,
      memberShippingDiscountCents: 0,
      totalCents: 10_000,
    });
  });

  it("keeps member discount cents at zero when the reward percentage wins", () => {
    expect(price({ tier: "elite", subtotal: 10_000, rewardPercent: 15, shipping: 1_000 })).toEqual({
      discountCents: 1_500,
      memberDiscountCents: 0,
      memberShippingDiscountCents: 1_000,
      totalCents: 8_500,
    });
  });

  it("does not discount shipping", () => {
    expect(price({ tier: "pro", subtotal: 1_000, shipping: 500 })).toEqual({
      discountCents: 50,
      memberDiscountCents: 50,
      memberShippingDiscountCents: 0,
      totalCents: 1_450,
    });
  });

  it("keeps guests and free members at zero member discount", () => {
    expect(price({ tier: "free", guest: true, subtotal: 1_001, shipping: 500 })).toMatchObject({
      memberDiscountCents: 0,
      memberShippingDiscountCents: 0,
      totalCents: 1_501,
    });
    expect(price({ tier: "plus", subtotal: 1_001, shipping: 500 })).toMatchObject({
      memberDiscountCents: 0,
      memberShippingDiscountCents: 0,
      totalCents: 1_501,
    });
  });

  it("rounds odd-cent percentage results as integer cents", () => {
    expect(price({ tier: "pro", subtotal: 101, shipping: 0 })).toEqual({
      discountCents: 5,
      memberDiscountCents: 5,
      memberShippingDiscountCents: 0,
      totalCents: 96,
    });
  });
});

describe("member checkout migration", () => {
  it("contains the forward-only order context and trigger replacement", () => {
    const migration = readdirSync(join(process.cwd(), "supabase/migrations"))
      .filter((file) => file.endsWith("_member_store_discount.sql"))
      .sort()
      .at(-1);
    expect(migration).toBeTruthy();

    const sql = readFileSync(join(process.cwd(), "supabase/migrations", migration!), "utf8");
    for (const column of [
      "member_tier_snapshot",
      "member_discount_pct",
      "member_discount_cents",
      "member_shipping_discount_cents",
    ]) {
      expect(sql).toContain(`ADD COLUMN IF NOT EXISTS ${column}`);
    }
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.orders_recompute_totals()");
    expect(sql).toContain("GREATEST(_member_pct, _reward_pct)");
  });
});
