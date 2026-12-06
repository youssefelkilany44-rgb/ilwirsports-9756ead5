// Quantity-break tiers ("1 / 2 / 3 piece") for the PDP. Tiers are declared in
// product.metadata.quantity_breaks.tiers and resolved against the product's
// own variants, so the variant's price_cents stays the single price authority:
// the price the block advertises is exactly what checkout charges, and savings
// are always real (derived from the tier prices, never an invented was-price).
export type QuantityBreakTierInput = { sku: string; qty: number; badge?: string };

export type ResolvedQuantityBreakTier = {
  sku: string;
  qty: number;
  badge?: string;
  variantId: string;
  priceCents: number;
  eachCents: number;
  saveCents: number;
};

export function readQuantityBreakTiers(metadata: unknown): QuantityBreakTierInput[] | null {
  const root = (metadata as { quantity_breaks?: unknown } | null | undefined)?.quantity_breaks;
  const tiers = (root as { tiers?: unknown } | null | undefined)?.tiers;
  if (!Array.isArray(tiers) || tiers.length < 2) return null;
  const seenQty = new Set<number>();
  const out: QuantityBreakTierInput[] = [];
  for (const raw of tiers) {
    const t = raw as { sku?: unknown; qty?: unknown; badge?: unknown } | null;
    if (typeof t?.sku !== "string" || !t.sku.trim()) return null;
    if (!Number.isSafeInteger(t?.qty) || (t.qty as number) < 1 || (t.qty as number) > 50) return null;
    if (seenQty.has(t.qty as number)) return null;
    seenQty.add(t.qty as number);
    out.push({
      sku: t.sku.trim(),
      qty: t.qty as number,
      ...(typeof t.badge === "string" && t.badge.trim() ? { badge: t.badge.trim() } : {}),
    });
  }
  return out.sort((a, b) => a.qty - b.qty);
}

export function resolveQuantityBreaks(
  metadata: unknown,
  variants: ReadonlyArray<{ id: string; sku?: string | null; price_cents?: number | null }>,
  fallbackPriceCents: number,
): ResolvedQuantityBreakTier[] | null {
  const tiers = readQuantityBreakTiers(metadata);
  if (!tiers) return null;
  const bySku = new Map(variants.map((v) => [v.sku?.trim() ?? "", v] as const));
  const resolved: ResolvedQuantityBreakTier[] = [];
  for (const tier of tiers) {
    const variant = bySku.get(tier.sku);
    if (!variant) return null;
    const priceCents =
      typeof variant.price_cents === "number" && variant.price_cents > 0
        ? variant.price_cents
        : fallbackPriceCents;
    resolved.push({
      ...tier,
      variantId: variant.id,
      priceCents,
      eachCents: Math.round(priceCents / tier.qty),
      saveCents: 0,
    });
  }
  // Savings are measured against the single-piece tier (qty 1); without one,
  // against the cheapest per-piece tier, so a multi-pack ladder never invents a
  // discount that the prices themselves do not contain.
  const base = resolved.find((t) => t.qty === 1) ?? resolved[0];
  const baseEach = base.priceCents / base.qty;
  for (const tier of resolved) {
    tier.saveCents = Math.max(0, Math.round(baseEach * tier.qty) - tier.priceCents);
  }
  return resolved;
}
