/**
 * Store pricing helpers — display mirrors of the commerce quote, never the
 * authority. The authoritative discount is computed SERVER-SIDE by
 * `calculateCommerceQuote()` (`src/lib/commerce-quote.ts`), resolved with
 * server inputs by `resolveCommerceQuote()` and snapshotted immutably by the
 * `finalize_commerce_quote` RPC; `orders_recompute_totals()` remains
 * legacy/preview compatibility only and must not reprice a snapshotted order
 * (constitution Principle II). Every helper below that derives a saving uses
 * the server-exact rule `round(fixed × pct)`, never
 * `fixed − round(fixed × (1 − pct))`.
 */
import { type MembershipTier, MEMBERSHIP_PRICING, TIER_LABEL, hasPerk } from "@/lib/membership-perks";

// Re-exported for consumers that import pricing helpers from this module.
export { TIER_LABEL };
import { isSupportedHitpayCurrency, isZeroDecimalCurrency } from "@/lib/store-currencies";

export function memberDiscountPct(tier: MembershipTier): number {
  // Ask the perk table instead of restating its numbers. Elite 10 / Pro 5 is
  // what `store.discount10` / `store.discount5` mean today, so this returns
  // exactly what the hardcoded version returned - and it keeps returning the
  // right thing the day PERK_MIN_TIER changes. A hardcoded percentage that
  // happens to be correct reads as verified, which is how it goes stale
  // unnoticed. The league fee path already resolves through hasPerk.
  if (hasPerk(tier, "store.discount10")) return 10;
  if (hasPerk(tier, "store.discount5")) return 5;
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
  // Server-exact (constitution Principle II): the quote engine computes the
  // discount as round(fixed × pct) and subtracts it. Rounding the discounted
  // price directly — round(fixed × (1 − pct)) — disagrees by one cent on
  // half-cent edges (e.g. 105¢ elite: 95 vs the server's 94).
  return priceCents - Math.round((priceCents * pct) / 100);
}

export function formatPriceCents(cents: number, currency = "MYR"): string {
  const cur = (currency || "MYR").trim().toUpperCase();
  const safeCur = isSupportedHitpayCurrency(cur) ? cur : "MYR";
  if (isZeroDecimalCurrency(safeCur)) {
    return `${safeCur} ${Math.round(cents / 100).toLocaleString("en-US")}`;
  }
  return `${safeCur} ${(cents / 100).toFixed(2)}`;
}

export function eliteGetsFreeShipping(tier: MembershipTier): boolean {
  // Same reason as memberDiscountPct: the perk table owns who gets free
  // shipping, this module only asks it.
  return hasPerk(tier, "store.freeShipping");
}

/**
 * Member (Pro/Elite) savings for the preview cart, mirroring the commerce
 * quote engine (`calculateCommerceQuote`) EXACTLY: member_pct applies to the
 * *fixed subtotal* (subtotal − bundle − signup − volume), never to shipping
 * and never additive.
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
 * Legacy/preview mirror of the old `orders_recompute_totals()` trigger
 * (migration 20260818160000_amount_freeship_promo.sql), kept for the admin
 * preview carts that cannot carry a persisted quote. It MUST NOT reprice a
 * snapshotted order: live cart, checkout, payment, receipt and refund all
 * consume `calculateCommerceQuote()` via `CommerceQuoteSummary`, never this.
 * Cart and checkout preview paths may call this; never derive a total inline
 * (that is how they drifted — cart showed the member discount, checkout showed
 * only a reward code → different totals).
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

/**
 * Spec 006 §9.2 / S-D01: Sequenced discounts for cart and checkout.
 * Applies max(welcome, member) — never both, never stacking.
 * Returns the winning discount and a single human-readable sentence.
 */
export type DiscountSequencingResult = {
  winner: "member" | "welcome" | "none";
  discountCents: number;
  discountPct: number;
  sentence: string;
  memberCents: number;
  welcomeCents: number;
};

export function sequenceStoreDiscounts({
  subtotalCents,
  welcomePct = 0,
  tier = "free",
  currency = "MYR",
}: {
  subtotalCents: number;
  welcomePct?: number;
  tier?: MembershipTier;
  currency?: string;
}): DiscountSequencingResult {
  const subtotal = Math.max(0, subtotalCents || 0);
  const memPct = memberDiscountPct(tier);
  const memberCents = Math.round((subtotal * memPct) / 100);
  const welcomeCents = Math.round((subtotal * Math.max(0, welcomePct || 0)) / 100);

  if (memberCents <= 0 && welcomeCents <= 0) {
    return {
      winner: "none",
      discountCents: 0,
      discountPct: 0,
      sentence: "",
      memberCents: 0,
      welcomeCents: 0,
    };
  }

  // When member discount is equal to or beats welcome discount, member discount wins.
  if (memberCents >= welcomeCents) {
    const formatted = formatPriceCents(memberCents, currency);
    return {
      winner: "member",
      discountCents: memberCents,
      discountPct: memPct,
      sentence: `${TIER_LABEL[tier]} member ${memPct}% discount applied (−${formatted})`,
      memberCents,
      welcomeCents,
    };
  }

  const formatted = formatPriceCents(welcomeCents, currency);
  return {
    winner: "welcome",
    discountCents: welcomeCents,
    discountPct: welcomePct,
    sentence: `First-purchase ${welcomePct}% welcome discount applied (−${formatted})`,
    memberCents,
    welcomeCents,
  };
}

/**
 * Spec 006 §9.2 / S-D03: Membership upsell on checkout.success.
 * Computes what the member price would have been on this exact order total,
 * and how many orders at this volume pay back the monthly membership fee.
 * If the user is already a paying member (pro/elite), returns null (no upsell).
 */
export type MembershipUpsellCalculation = {
  tier: "pro" | "elite";
  orderTotalCents: number;
  memberPriceCents: number;
  savingCents: number;
  ordersToRepay: number;
  monthlyCostCents: number;
  headline: string;
  subline: string;
};

export function computeMembershipUpsell(
  orderTotalCents: number,
  currency = "MYR",
  userTier: MembershipTier = "free",
  targetTier: "pro" | "elite" = "pro",
): MembershipUpsellCalculation | null {
  // Existing paying members receive no upsell.
  if (userTier === "pro" || userTier === "elite") {
    return null;
  }
  if (orderTotalCents <= 0) {
    return null;
  }

  const discountPct = memberDiscountPct(targetTier);
  const savingCents = Math.round((orderTotalCents * discountPct) / 100);
  const memberPriceCents = Math.max(0, orderTotalCents - savingCents);

  const monthlyCostCents = (MEMBERSHIP_PRICING[targetTier]?.monthly ?? 29) * 100;
  const ordersToRepay = savingCents > 0 ? Math.ceil(monthlyCostCents / savingCents) : 0;

  const memberPriceFmt = formatPriceCents(memberPriceCents, currency);
  const headline = `Your member price on this order would have been ${memberPriceFmt}.`;
  const subline =
    ordersToRepay > 0
      ? `Membership pays for itself in ${ordersToRepay} ${ordersToRepay === 1 ? "order" : "orders"}.`
      : `Unlock ${discountPct}% off every store purchase with ${TIER_LABEL[targetTier]}.`;

  return {
    tier: targetTier,
    orderTotalCents,
    memberPriceCents,
    savingCents,
    ordersToRepay,
    monthlyCostCents,
    headline,
    subline,
  };
}

/**
 * Spec 006 §9.2 / S-D04: Cumulative savings for /orders.
 * For members: calculates total saved across their orders.
 * For non-members: calculates hypothetical "would have saved" as a Pro member.
 * Zero-order accounts return null (negative control: no RM 0.00 figure).
 */
export type CumulativeOrderSavings = {
  isMember: boolean;
  totalSavedCents: number;
  currency: string;
  orderCount: number;
  label: string;
  formattedAmount: string;
};

/** A terminal order status alone does not prove it was a live purchase.
 * In November 2026 the historical production orders included paid/shipped
 * SANDBOX orders and delivered FREE claims. Never advertise those as money
 * saved by a purchased membership. Unknown legacy mode remains unverified.
 */
const SAVED_ORDER_STATUSES = new Set(["paid", "packed", "shipped", "delivered"]);

export function computeCumulativeOrderSavings(
  allOrders: Array<{
    status?: string | null;
    payment_mode?: string | null;
    total_cents?: number | null;
    member_discount_cents?: number | null;
    currency?: string | null;
  }>,
  userTier: MembershipTier = "free",
): CumulativeOrderSavings | null {
  // Both the terminal status AND the real-money environment are required.
  // A23: cancelled/abandoned, preview/sandbox, free and legacy-unknown orders
  // cannot inflate either actual member savings or hypothetical Pro savings.
  const orders = (allOrders ?? []).filter((o) =>
    SAVED_ORDER_STATUSES.has(String(o.status ?? "")) && o.payment_mode === "live");
  if (orders.length === 0) {
    return null;
  }

  const isMember = userTier === "pro" || userTier === "elite";
  const currency = orders[0]?.currency ?? "MYR";

  if (isMember) {
    const totalSavedCents = orders.reduce(
      (sum, o) => sum + Math.max(0, o.member_discount_cents ?? 0),
      0,
    );
    const formatted = formatPriceCents(totalSavedCents, currency);
    return {
      isMember: true,
      totalSavedCents,
      currency,
      orderCount: orders.length,
      label: `You have saved ${formatted} with your ${TIER_LABEL[userTier]} membership`,
      formattedAmount: formatted,
    };
  }

  // Non-member: hypothetical "would have saved" as Pro member (5%)
  const discountPct = memberDiscountPct("pro");
  const hypotheticalSavedCents = orders.reduce((sum, o) => {
    const total = Math.max(0, o.total_cents ?? 0);
    return sum + Math.round((total * discountPct) / 100);
  }, 0);
  const formatted = formatPriceCents(hypotheticalSavedCents, currency);

  return {
    isMember: false,
    totalSavedCents: hypotheticalSavedCents,
    currency,
    orderCount: orders.length,
    label: `You would have saved ${formatted} as a Pro member`,
    formattedAmount: formatted,
  };
}

