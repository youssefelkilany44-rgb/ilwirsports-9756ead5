/**
 * Spec 037-A12 — evidence-backed, approval-only Store Brain recommendations.
 * Produces no campaigns, writes, or guaranteed lift estimates. No personal data.
 * An observation across two event streams is NOT a customer-cohort conversion rate.
 */
export type StoreBrainDraft = {
  title: string;
  reason: string;
  expectedImpact: string;
  risk: "low" | "medium" | "high";
  featureFlagKey: string;
  evidence: { source: string; windowStart: string; windowEnd: string; observation: string };
  proposedAction: string;
  measurement: string;
  rollbackPlan: string;
  approvalState: "draft";
};

export type StoreBrainDraftInput = {
  windowStart: string;
  windowEnd: string;
  views: number;
  addToCart: number;
  checkoutStarts: number;
  paidOrders: number;
  topWishlisted?: { title: string; saves: number } | null;
  feedSkippedSample: number;
  feedAvailable: boolean;
};

/** Exact observations only; missing data produces no speculative suggestions. */
export function buildStoreBrainDrafts(input: StoreBrainDraftInput): StoreBrainDraft[] {
  const out: StoreBrainDraft[] = [];
  const base = { windowStart: input.windowStart, windowEnd: input.windowEnd };
  const w = input.topWishlisted;
  if (w && Number.isInteger(w.saves) && w.saves >= 3 && w.title.trim()) {
    out.push({
      title: `Test featuring "${w.title}" on the storefront`,
      reason: `${w.saves} recorded wishlist saves for this item. Saves indicate interest, not purchases.`,
      expectedImpact: "Unknown; measure change against a control, not an assumed uplift.",
      risk: "low",
      featureFlagKey: "store_brain_feature_top_wishlist",
      evidence: { ...base, source: "wishlists", observation: `${w.saves} recorded saves for ${w.title}` },
      proposedAction: "Draft a featured placement and review the product's publish and stock eligibility before a controlled test.",
      measurement: "Compare eligible product views and add-to-cart events with a comparable pre-test period or control.",
      rollbackPlan: "Remove the featured placement if tracking degrades, stock is unavailable, or the measured outcome is negative.",
      approvalState: "draft",
    });
  }
  if (input.checkoutStarts >= 3 && input.paidOrders === 0) {
    out.push({
      title: "Audit checkout completion before changing offers",
      reason: `${input.checkoutStarts} recorded checkout-start events and zero recorded payment-success events in this time window. These are event counts, not joined shopper journeys.`,
      expectedImpact: "No improvement estimate until checkout and provider receipts are reconciled.",
      risk: "medium",
      featureFlagKey: "store_brain_checkout_diagnostic",
      evidence: { ...base, source: "store_events", observation: `${input.checkoutStarts} checkout starts; ${input.paidOrders} payment-success events` },
      proposedAction: "Inspect payment-mode classification, duplicate events, shipping quotes and signed provider settlement receipts; create a remediation draft.",
      measurement: "Reconcile started checkouts to verified provider outcomes and compare error rate before/after an approved fix.",
      rollbackPlan: "Revert any approved checkout UI experiment if error rates rise; never change payment rails automatically.",
      approvalState: "draft",
    });
  }
  if (input.feedAvailable && input.feedSkippedSample > 0) {
    out.push({
      title: "Review locally excluded feed products",
      reason: `At least ${input.feedSkippedSample} sampled catalog products were excluded by the local feed generator. This does not prove rejection by Google, Meta, TikTok or Shopee.`,
      expectedImpact: "Unknown until a provider submission and accepted-product receipt are verified.",
      risk: "low",
      featureFlagKey: "store_brain_feed_repair",
      evidence: { ...base, source: "store_feed.loadFeedItems", observation: `At least ${input.feedSkippedSample} locally skipped items (sample capped)` },
      proposedAction: "Review skip reasons against the published catalog; draft source corrections and obtain the channel's actual processing status.",
      measurement: "Compare local eligible count, submitted count, accepted count and rejected count using dated provider receipts.",
      rollbackPlan: "Restore the last verified feed version if catalog parity or provider acceptance worsens.",
      approvalState: "draft",
    });
  }
  return out.slice(0, 3);
}
