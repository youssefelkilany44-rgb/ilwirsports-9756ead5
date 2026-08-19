/**
 * Store pricing helpers — single source of truth for the *display* of member
 * prices. The authoritative discount is applied SERVER-SIDE by the
 * `orders_recompute_totals` trigger; this module only mirrors that math so
 * UI teasers and cart strips match what the user will actually pay.
 *
 * Keep in sync with the trigger:
 *   elite → 10%, pro → 5%, plus/free → 0
 */
import type { MembershipTier } from "@/lib/membership-perks";

export function memberDiscountPct(tier: MembershipTier): number {
  if (tier === "elite") return 10;
  if (tier === "pro") return 5;
  return 0;
}

/** Resolves the tier whose price the user *currently* sees (free→Plus teaser shows Pro price). */
export function teaserTierFor(tier: MembershipTier): MembershipTier {
  // Non-discount tiers see the Pro price as the upgrade teaser.
  if (tier === "free" || tier === "plus") return "pro";
  return tier;
}

export function applyMemberPrice(priceCents: number, tier: MembershipTier): number {
  const pct = memberDiscountPct(tier);
  if (pct <= 0) return priceCents;
  return Math.round(priceCents * (1 - pct / 100));
}

export function formatPriceCents(cents: number, currency = "MYR"): string {
  const cur = (currency || "MYR").toUpperCase();
  return `${cur} ${(cents / 100).toFixed(2)}`;
}

export function eliteGetsFreeShipping(tier: MembershipTier): boolean {
  return tier === "elite";
}

/**
 * Member (Pro/Elite) savings for a cart, mirroring the `orders_recompute_totals`
 * trigger EXACTLY: member_pct applies to the *fixed subtotal*
 * (subtotal − bundle − signup − volume), never to shipping and never additive.
 *
 * Returns the fixed subtotal and the cents saved so the cart can show the saving
 * AND subtract the SAME number from the grand total — they can never diverge.
 * (Regression guard for the "−MYR shown but Total unchanged" bug.)
 */
export function memberSavingsForCart(
  subtotalCents: number,
  bundleCents: number,
  signupCents: number,
  volumeCents: number,
  tier: MembershipTier,
): { fixedSubtotalCents: number; memberSavedCents: number } {
  const fixedSubtotalCents = Math.max(
    0,
    subtotalCents - (bundleCents || 0) - (signupCents || 0) - (volumeCents || 0),
  );
  const memberSavedCents = fixedSubtotalCents - applyMemberPrice(fixedSubtotalCents, tier);
  return { fixedSubtotalCents, memberSavedCents };
}

/**
 * Single source of truth for the *displayed* order total across the cart AND
 * checkout summary — mirrors `orders_recompute_totals()` (migration
 * 20260818160000_amount_freeship_promo.sql) EXACTLY so the number the user sees
 * before paying equals what the server charges. Cart and checkout MUST both call
 * this; never re-derive the total inline (that is how they drifted — cart showed
 * the member discount, checkout showed only a reward code → different totals).
 *
 * Trigger order of operations, reproduced:
 *   1. member_pct: elite 10, pro 5, else 0.
 *   2. A fixed-amount OR free-shipping promo code is MUTUALLY EXCLUSIVE with the
 *      member perk → it zeroes member_pct (percentages never stack).
 *   3. fixed_subtotal = max(0, subtotal − bundle − signup − volume).
 *   4. effective_pct = GREATEST(member_pct, reward_pct); discount = round(fixed × pct).
 *   5. product_total = fixed − discount, then − min(reward_amount, product_total).
 *   6. shipping: base rate, free when subtotal ≥ free_above; elite (10%) and a
 *      free-shipping code each zero it.
 *   7. total = product_total + shipping.
 */
export type StoreOrderTotalsInput = {
  subtotalCents: number;
  bundleCents?: number;
  signupCents?: number;
  volumeCents?: number;
  /** Base shipping already resolved for the region (before free-ship perks). */
  baseShippingCents?: number;
  /** True when the subtotal qualifies for free shipping by threshold. */
  freeShippingByThreshold?: boolean;
  tier: MembershipTier;
  /** Applied percent reward code (0 when none). */
  rewardPercent?: number;
  /** Applied fixed-amount reward code, in cents (0 when none). */
  rewardAmountCents?: number;
  /** Applied free-shipping reward code. */
  rewardFreeShipping?: boolean;
};

export type StoreOrderTotals = {
  fixedSubtotalCents: number;
  memberPct: number;
  rewardPct: number;
  effectivePct: number;
  /** Which benefit actually applied — for the display label. */
  effectiveSource: "member" | "reward" | "none";
  /** Percent-discount cents (the GREATEST(member,reward) applied to fixed subtotal). */
  percentDiscountCents: number;
  /** Fixed-amount reward applied after the percent (capped at product total). */
  rewardAmountAppliedCents: number;
  /** Total savings off the product portion (percent + fixed amount). */
  productSavedCents: number;
  shippingCents: number;
  /** True when a perk zeroed shipping (elite or free-ship code). */
  shippingWaived: boolean;
  totalCents: number;
};

export function computeStoreOrderTotals(input: StoreOrderTotalsInput): StoreOrderTotals {
  const subtotal = Math.max(0, input.subtotalCents || 0);
  const bundle = Math.max(0, input.bundleCents || 0);
  const signup = Math.max(0, input.signupCents || 0);
  const volume = Math.max(0, input.volumeCents || 0);
  const rewardPct = Math.max(0, input.rewardPercent || 0);
  const rewardAmount0 = Math.max(0, input.rewardAmountCents || 0);
  const rewardFreeShip = !!input.rewardFreeShipping;

  // Step 2: a fixed-amount / free-shipping code excludes the member percent.
  const memberPct =
    rewardAmount0 > 0 || rewardFreeShip ? 0 : memberDiscountPct(input.tier);

  // Steps 3–5: percent on the fixed subtotal, then the fixed-amount code.
  const fixedSubtotalCents = Math.max(0, subtotal - bundle - signup - volume);
  const effectivePct = Math.max(memberPct, rewardPct);
  const percentDiscountCents = Math.round((fixedSubtotalCents * effectivePct) / 100);
  let productTotal = Math.max(0, fixedSubtotalCents - percentDiscountCents);
  const rewardAmountAppliedCents = Math.min(rewardAmount0, productTotal);
  productTotal -= rewardAmountAppliedCents;

  // Step 6: shipping, with perk waivers (elite 10% or a free-shipping code).
  let shippingCents = input.freeShippingByThreshold
    ? 0
    : Math.max(0, input.baseShippingCents || 0);
  const shippingWaived = memberPct === 10 || rewardFreeShip;
  if (shippingWaived) shippingCents = 0;

  const effectiveSource: StoreOrderTotals["effectiveSource"] =
    effectivePct <= 0 ? "none" : memberPct >= rewardPct ? "member" : "reward";

  return {
    fixedSubtotalCents,
    memberPct,
    rewardPct,
    effectivePct,
    effectiveSource,
    percentDiscountCents,
    rewardAmountAppliedCents,
    productSavedCents: percentDiscountCents + rewardAmountAppliedCents,
    shippingCents,
    shippingWaived,
    totalCents: productTotal + shippingCents,
  };
}
