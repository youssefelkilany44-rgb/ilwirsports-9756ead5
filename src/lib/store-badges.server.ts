/**
 * Server-only: compute the REAL best-seller product ID set from paid
 * orders in the last N days. Never hardcoded. Cached in-process for a
 * short TTL to keep the storefront fast; the cache is per Worker
 * instance and self-heals on cold start.
 */
let cache: { at: number; ids: Set<string> } | null = null;
const TTL_MS = 5 * 60 * 1000; // 5 min

export async function computeBestSellerIds(
  supabaseAdmin: any,
  opts: { sinceDays?: number; topPercent?: number; minProducts?: number } = {},
): Promise<Set<string>> {
  const sinceDays = opts.sinceDays ?? 30;
  const topPercent = opts.topPercent ?? 10;
  const minProducts = opts.minProducts ?? 3;

  if (cache && Date.now() - cache.at < TTL_MS) return cache.ids;

  // Prefer the scheduled cache table (refreshed hourly by pg_cron).
  try {
    const { data: cached } = await supabaseAdmin
      .from("store_best_sellers")
      .select("product_id, updated_at")
      .limit(500);
    if (cached && cached.length > 0) {
      const ids = new Set<string>((cached as any[]).map((r) => r.product_id));
      cache = { at: Date.now(), ids };
      return ids;
    }
  } catch (e) {
    console.warn("[store-badges] cache table read failed:", (e as Error).message);
  }

  try {
    const since = new Date(Date.now() - sinceDays * 24 * 3600 * 1000).toISOString();
    // Real paid orders in window.
    const { data: orders } = await supabaseAdmin
      .from("orders")
      .select("id, status, created_at")
      .gte("created_at", since)
      .in("status", ["paid", "shipped", "delivered", "packed"]);
    const orderIds = (orders ?? []).map((o: any) => o.id);
    if (orderIds.length === 0) {
      const empty = new Set<string>();
      cache = { at: Date.now(), ids: empty };
      return empty;
    }

    const { data: items } = await supabaseAdmin
      .from("order_items")
      .select("order_id, quantity, variant_id, product_variants:variant_id(product_id)")
      .in("order_id", orderIds);

    const totals = new Map<string, number>();
    for (const it of (items ?? []) as any[]) {
      const pid = it.product_variants?.product_id;
      if (!pid) continue;
      const q = Number(it.quantity) || 0;
      totals.set(pid, (totals.get(pid) ?? 0) + q);
    }

    const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1]);
    const cutoff = Math.max(minProducts, Math.ceil(ranked.length * (topPercent / 100)));
    const ids = new Set(ranked.slice(0, cutoff).map(([id]) => id));

    cache = { at: Date.now(), ids };
    return ids;
  } catch (e) {
    console.warn("[store-badges] computeBestSellerIds failed:", (e as Error).message);
    return cache?.ids ?? new Set<string>();
  }
}

/** Sum real variant stock; null if variants array is missing. */
export function sumStock(
  variants: Array<{ stock: number | null }> | null | undefined,
): number | null {
  if (!variants) return null;
  let total = 0;
  for (const v of variants) total += Math.max(0, Number(v?.stock ?? 0));
  return total;
}
