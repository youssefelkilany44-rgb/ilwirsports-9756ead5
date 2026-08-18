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
