/**
 * Pure helpers shared between server and client for the STORE PASS H
 * AOV boosters (GWP + volume tiers + promo banner). All money math is
 * ALSO re-computed server-side; these helpers exist only so the client
 * can mirror the display without re-hitting the network on every tick.
 */

export type GwpRewardType = "product" | "barakah";

export type GwpOffer = {
  id: string;
  active: boolean;
  title: string;
  reward_type: GwpRewardType;
  threshold_cents: number;
  currency: string;
  gift_product_id: string | null;
  gift_variant_id: string | null;
  selection_mode?: "automatic" | "customer";
  gift_quantity?: number;
  gift_variant_options?: Array<{ id: string; label: string }>;
  gift_product?: {
    slug: string;
    title: string;
    image_url: string | null;
  } | null;
  barakah_amount_cents: number | null;
  copy_progress: string | null;
  copy_unlocked: string | null;
};

export type VolumeTier = {
  id: string;
  product_id: string | null; // null = store-wide
  min_qty: number;
  discount_pct: number;
  active: boolean;
};

export type PromoBanner = {
  id: string;
  headline: string;
  subtext: string | null;
  link_url: string | null;
  link_label: string | null;
  starts_at: string;
  ends_at: string;
  active: boolean;
  dismissible: boolean;
  variant: "obsidian" | "gold" | "emerald";
};

export type GwpState =
  | { active: false }
  | {
      active: true;
      offer: GwpOffer;
      subtotal_cents: number;
      threshold_cents: number;
      remaining_cents: number;
      reached: boolean;
      progress_pct: number;
      message: string;
    };

export type VolumeAppliedTier = {
  product_id: string | null;
  product_title: string | null;
  matched_qty: number;
  min_qty: number;
  discount_pct: number;
  discount_cents: number;
};

export type VolumeState = {
  discount_cents: number;
  applied: VolumeAppliedTier[];
};

/**
 * Compute the best volume discount for a cart. Per-product tiers apply
 * to that product's line-cents; store-wide tiers apply to overall
 * quantity across the cart. Highest single tier per product wins;
 * highest store-wide tier applies once to the remaining subtotal (never
 * stacked with per-product on the same product's lines).
 */
export function computeVolumeDiscount(
  lines: Array<{
    product_id: string | null;
    product_title: string | null;
    quantity: number;
    line_cents: number;
  }>,
  tiers: VolumeTier[],
): VolumeState {
  if (!tiers.length || !lines.length) return { discount_cents: 0, applied: [] };
  const active = tiers.filter((t) => t.active);
  const applied: VolumeAppliedTier[] = [];
  let total = 0;

  // Per-product first
  const perProduct = new Map<string, VolumeTier[]>();
  const storeWide: VolumeTier[] = [];
  for (const t of active) {
    if (t.product_id) {
      const arr = perProduct.get(t.product_id) ?? [];
      arr.push(t);
      perProduct.set(t.product_id, arr);
    } else {
      storeWide.push(t);
    }
  }

  const productMatched = new Set<string>();
  for (const line of lines) {
    if (!line.product_id) continue;
    const tiers = perProduct.get(line.product_id);
    if (!tiers?.length) continue;
    const eligible = tiers.filter((t) => line.quantity >= t.min_qty);
    if (!eligible.length) continue;
    const best = eligible.reduce((a, b) => (b.discount_pct > a.discount_pct ? b : a));
    const disc = Math.floor((line.line_cents * best.discount_pct) / 100);
    if (disc > 0) {
      total += disc;
      applied.push({
        product_id: line.product_id,
        product_title: line.product_title,
        matched_qty: line.quantity,
        min_qty: best.min_qty,
        discount_pct: best.discount_pct,
        discount_cents: disc,
      });
      productMatched.add(line.product_id);
    }
  }

  // Store-wide, applied once to the remainder (lines that did not match
  // a per-product tier). Prevents stacking two discounts on the same
  // lines.
  if (storeWide.length) {
    const remainder = lines.filter((l) => !l.product_id || !productMatched.has(l.product_id));
    const remainderQty = remainder.reduce((a, l) => a + l.quantity, 0);
    const remainderCents = remainder.reduce((a, l) => a + l.line_cents, 0);
    const eligible = storeWide.filter((t) => remainderQty >= t.min_qty);
    if (eligible.length && remainderCents > 0) {
      const best = eligible.reduce((a, b) => (b.discount_pct > a.discount_pct ? b : a));
      const disc = Math.floor((remainderCents * best.discount_pct) / 100);
      if (disc > 0) {
        total += disc;
        applied.push({
          product_id: null,
          product_title: null,
          matched_qty: remainderQty,
          min_qty: best.min_qty,
          discount_pct: best.discount_pct,
          discount_cents: disc,
        });
      }
    }
  }

  return { discount_cents: total, applied };
}

/**
 * Barakah is retired as a COMMERCIAL promise (owner decision, 2026-09-06).
 *
 * A donation attached to a purchase is a commitment to a third party that the
 * app had no mechanism to honour, track or report on: `barakahFund` sat in
 * UNBUILT_PERKS, and the only implementation was a row in
 * `barakah_fund_ledger` that nothing ever paid out. "Coming soon" on a
 * charitable pledge is still a pledge.
 *
 * This is the single chokepoint. Every customer-facing Barakah commerce
 * surface - the cart progress bar, the unlock copy, the checkout line, the
 * order field - reads from `computeGwpState`. Deactivating the reward type
 * here retires all of them at once and is backward compatible: a historical
 * `store_gwp_offers` row keeps its data and simply stops rendering, so nothing
 * needs deleting and no paid order loses its history.
 *
 * Barakah as a SPIRITUAL surface is untouched - the ambience toggle, the
 * backdrop, the Deen pillar and the settings page all remain. The removal is
 * of the money promise, not of the idea.
 *
 * Replacement benefits are the ones the store can actually deliver today and
 * that already have real gates: store.earlyAccess48h/72h, store.discount5/10,
 * store.freeShipping, boost.24hMonthly/7dMonthly.
 */
export const RETIRED_GWP_REWARD_TYPES: ReadonlySet<GwpRewardType> = new Set<GwpRewardType>([
  "barakah",
]);

export function computeGwpState(subtotalCents: number, offer: GwpOffer | null): GwpState {
  if (!offer || !offer.active) return { active: false };
  if (RETIRED_GWP_REWARD_TYPES.has(offer.reward_type)) return { active: false };
  const threshold = offer.threshold_cents;
  const reached = subtotalCents >= threshold;
  const remaining = Math.max(0, threshold - subtotalCents);
  const pct = threshold > 0 ? Math.min(100, Math.round((subtotalCents / threshold) * 100)) : 0;
  const giftLabel = offer.gift_product?.title
    ? `your free ${offer.gift_product.title}`
    : "your free gift";
  const message = reached
    ? `Spend threshold reached. ${giftLabel} is subject to eligibility and stock confirmation in the checkout quote.`
    : (offer.copy_progress ??
      `Add ${formatMoney(remaining, offer.currency)} more to unlock ${giftLabel}.`);
  return {
    active: true,
    offer,
    subtotal_cents: subtotalCents,
    threshold_cents: threshold,
    remaining_cents: remaining,
    reached,
    progress_pct: pct,
    message,
  };
}

export function formatMoney(cents: number, currency = "MYR"): string {
  const cur = (currency || "MYR").toUpperCase();
  try {
    return new Intl.NumberFormat("en-MY", { style: "currency", currency: cur }).format(cents / 100);
  } catch {
    return `${cur} ${(cents / 100).toFixed(2)}`;
  }
}

export function isBannerLive(
  b: Pick<PromoBanner, "active" | "starts_at" | "ends_at">,
  now = Date.now(),
): boolean {
  if (!b.active) return false;
  const s = new Date(b.starts_at).getTime();
  const e = new Date(b.ends_at).getTime();
  if (Number.isNaN(s) || Number.isNaN(e)) return false;
  return now >= s && now <= e;
}
