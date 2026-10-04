/**
 * Store product badges — HONEST-ONLY.
 *
 * Every badge here MUST be computed from real data. Never accept a
 * hardcoded/decorative badge from the DB. Priority order (only the
 * top-priority badge should be surfaced on a card; PDP may show more):
 *
 *   1. best_seller  — computed server-side from real paid orders (30d).
 *   2. sale         — only when compare_at_price_cents > price_cents.
 *   3. new          — created_at within NEW_WINDOW_DAYS.
 *   4. low_stock    — sum of real variant stock < LOW_STOCK_THRESHOLD.
 *   5. limited      — admin flag AND stock actually low OR sold_out.
 */
export const NEW_WINDOW_DAYS = 21;
export const LOW_STOCK_THRESHOLD = 10;

/**
 * Spec 015 T081 / FR-E02 — a product earns "best seller" only with at least
 * this many paid units in the window (store_settings.min_badge_paid_units).
 * Popularity without a sales floor is decoration.
 */
export const DEFAULT_MIN_BADGE_PAID_UNITS = 10;

export function meetsBestSellerThreshold(
  paidUnits: number | null | undefined,
  minUnits: number = DEFAULT_MIN_BADGE_PAID_UNITS,
): boolean {
  if (typeof paidUnits !== "number" || !Number.isFinite(paidUnits)) return false;
  return paidUnits >= minUnits;
}

export type ProductBadge = "best_seller" | "sale" | "new" | "low_stock" | "limited";

export type BadgeInput = {
  id: string;
  created_at?: string | null;
  price_cents: number;
  compare_at_price_cents?: number | null;
  status?: string | null;
  metadata?: Record<string, any> | null;
  /** Sum of variant.stock — pass null if unknown (badge is skipped). */
  total_stock?: number | null;
};

export function deriveBadges(
  p: BadgeInput,
  bestSellerIds: Set<string> | null,
  now: number = Date.now(),
): ProductBadge[] {
  const out: ProductBadge[] = [];

  // Best seller — REAL sales, server-computed set only.
  if (bestSellerIds && bestSellerIds.has(p.id)) out.push("best_seller");

  // Sale — real "was" price above current.
  if (typeof p.compare_at_price_cents === "number" && p.compare_at_price_cents > p.price_cents) {
    out.push("sale");
  }

  // New — created_at within window.
  if (p.created_at) {
    const created = new Date(p.created_at).getTime();
    if (!Number.isNaN(created) && now - created < NEW_WINDOW_DAYS * 24 * 3600 * 1000) {
      out.push("new");
    }
  }

  // Low stock — real inventory only.
  if (
    typeof p.total_stock === "number" &&
    p.total_stock > 0 &&
    p.total_stock < LOW_STOCK_THRESHOLD
  ) {
    out.push("low_stock");
  }

  // Limited — admin flag, but only meaningful when stock is genuinely low
  // or product is sold_out. Never a decorative sticker.
  const limitedFlag =
    Boolean((p.metadata as any)?.limited) || (p.status ?? "").toLowerCase() === "limited";
  const soldOut = (p.status ?? "").toLowerCase() === "sold_out";
  if (
    limitedFlag &&
    (soldOut ||
      (typeof p.total_stock === "number" &&
        p.total_stock > 0 &&
        p.total_stock < LOW_STOCK_THRESHOLD * 2))
  ) {
    out.push("limited");
  }

  return out;
}

/**
 * Truthful low-stock label. When the real remaining unit count is known and
 * genuinely low, name the number ("Only 3 left") instead of a vague "Low Stock".
 * Falls back to the generic label when the count is unknown or not low — never
 * invents or rounds a figure. `low_stock` is only ever derived from
 * total_stock in [1, LOW_STOCK_THRESHOLD), so a mismatch degrades safely.
 */
export function lowStockLabel(totalStock: number | null | undefined): string {
  if (typeof totalStock === "number" && totalStock > 0 && totalStock < LOW_STOCK_THRESHOLD) {
    return totalStock === 1 ? "Only 1 left" : `Only ${totalStock} left`;
  }
  return BADGE_LABEL.low_stock;
}

/**
 * Display label for a card badge. Only `low_stock` and a stock-backed `limited`
 * carry a live count; everything else uses its static label.
 */
export function badgeLabel(badge: ProductBadge, totalStock?: number | null): string {
  if (badge === "low_stock") return lowStockLabel(totalStock);
  return BADGE_LABEL[badge];
}

export function topBadge(badges: ProductBadge[] | undefined | null): ProductBadge | null {
  if (!badges || badges.length === 0) return null;
  const order: ProductBadge[] = ["best_seller", "sale", "new", "low_stock", "limited"];
  for (const b of order) if (badges.includes(b)) return b;
  return badges[0];
}

export const BADGE_LABEL: Record<ProductBadge, string> = {
  best_seller: "Popular this month",
  sale: "Sale",
  new: "New",
  low_stock: "Low Stock",
  limited: "Limited",
};

/**
 * Tailwind class combos per badge. Obsidian/gold/emerald palette.
 * Reduced-motion safe: no animation classes here.
 */
export const BADGE_CLASS: Record<ProductBadge, string> = {
  best_seller:
    "bg-gradient-to-r from-amber-400 to-amber-300 text-onyx shadow-[0_0_18px_rgba(212,175,55,0.45)]",
  sale: "bg-emerald-500/90 text-onyx",
  new: "bg-pearl/95 text-onyx",
  low_stock: "bg-red-500/85 text-white",
  limited:
    "bg-gradient-to-r from-amber-400 to-amber-300 text-onyx shadow-[0_0_18px_rgba(212,175,55,0.45)]",
};
