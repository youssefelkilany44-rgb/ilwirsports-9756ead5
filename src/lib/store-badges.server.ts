/**
 * Server-only: compute the REAL best-seller product ID set from paid
 * orders in the last N days. Never hardcoded. Cached in-process for a
 * short TTL to keep the storefront fast; the cache is per Worker
 * instance and self-heals on cold start.
 */
import { sumAvailable } from "@/lib/store-availability";
import { DEFAULT_MIN_BADGE_PAID_UNITS, meetsBestSellerThreshold } from "@/lib/store-badges";

type BestSellerCache = { key: string; expiresAt: number; ids: Set<string> };
type BestSellerCacheRow = {
  product_id?: string | null;
  updated_at?: string | null;
  window_days?: number | null;
};
type PaidOrderRow = { id?: string | null };
type BestSellerOrderItem = {
  order_id?: string | null;
  quantity?: number | null;
  product_variants?: { product_id?: string | null } | null;
};

let cache: BestSellerCache | null = null;
const TTL_MS = 5 * 60 * 1000; // 5 min
const DB_CACHE_MAX_AGE_MS = 2 * 60 * 60 * 1000; // scheduled hourly; reject stale truth

export function freshInProcessBestSellerIds(
  entry: BestSellerCache | null,
  now: number = Date.now(),
  expectedKey: string = entry?.key ?? "",
): Set<string> | null {
  if (
    !entry ||
    entry.key !== expectedKey ||
    now >= entry.expiresAt ||
    entry.expiresAt - now > TTL_MS
  ) {
    return null;
  }
  return entry.ids;
}

function bestSellerCacheFromRows(
  rows: BestSellerCacheRow[],
  now: number = Date.now(),
  expectedWindowDays: number = 30,
  key: string = `${expectedWindowDays}:10:3`,
): BestSellerCache | null {
  if (rows.length === 0) return null;
  if (rows.some((row) => row.window_days !== expectedWindowDays)) return null;
  const timestamps = rows.map((row) => Date.parse(row.updated_at ?? ""));
  if (
    timestamps.some(
      (timestamp) =>
        !Number.isFinite(timestamp) || timestamp > now || now - timestamp >= DB_CACHE_MAX_AGE_MS,
    )
  ) {
    return null;
  }
  const databaseExpiry = Math.min(...timestamps) + DB_CACHE_MAX_AGE_MS;
  return {
    key,
    expiresAt: Math.min(now + TTL_MS, databaseExpiry),
    ids: new Set(rows.map((row) => row.product_id).filter((id): id is string => Boolean(id))),
  };
}

export function freshBestSellerIds(
  rows: BestSellerCacheRow[],
  now: number = Date.now(),
  expectedWindowDays: number = 30,
): Set<string> | null {
  return bestSellerCacheFromRows(rows, now, expectedWindowDays)?.ids ?? null;
}

export function completeQueryRows(rows: readonly unknown[], totalCount: number | null): boolean {
  return totalCount !== null && totalCount === rows.length;
}

export function scheduledBestSellerCacheMatchesPolicy(
  topPercent: number,
  minProducts: number,
): boolean {
  return topPercent === 10 && minProducts === 3;
}

export function sumPaidProductUnits(
  items: Array<{ order_id?: string | null; quantity?: number | null }>,
  paidOrderIds: ReadonlySet<string>,
): number {
  return items.reduce((total, item) => {
    if (!item.order_id || !paidOrderIds.has(item.order_id)) return total;
    return total + Math.max(0, Number(item.quantity) || 0);
  }, 0);
}

export async function computeBestSellerIds(
  supabaseAdmin: any,
  opts: { sinceDays?: number; topPercent?: number; minProducts?: number } = {},
): Promise<Set<string>> {
  const sinceDays = opts.sinceDays ?? 30;
  const topPercent = opts.topPercent ?? 10;
  const minProducts = opts.minProducts ?? 3;
  const cacheKey = `${sinceDays}:${topPercent}:${minProducts}`;

  const inProcessIds = freshInProcessBestSellerIds(cache, Date.now(), cacheKey);
  if (inProcessIds) return inProcessIds;

  // Prefer the scheduled cache table (refreshed hourly by pg_cron).
  try {
    const {
      data: cached,
      count: cachedCount,
      error: cachedError,
    } = await supabaseAdmin
      .from("store_best_sellers")
      .select("product_id, updated_at, window_days, rank", { count: "exact" })
      .eq("window_days", sinceDays)
      .order("rank", { ascending: true })
      .limit(500);
    if (cachedError) throw cachedError;
    const cachedRows = (cached ?? []) as BestSellerCacheRow[];
    const freshCache =
      scheduledBestSellerCacheMatchesPolicy(topPercent, minProducts) &&
      completeQueryRows(cachedRows, cachedCount)
        ? bestSellerCacheFromRows(cachedRows, Date.now(), sinceDays, cacheKey)
        : null;
    if (freshCache) {
      cache = freshCache;
      return freshCache.ids;
    }
  } catch (e) {
    console.warn("[store-badges] cache table read failed:", (e as Error).message);
  }

  try {
    const since = new Date(Date.now() - sinceDays * 24 * 3600 * 1000).toISOString();
    // Real paid orders in window.
    const {
      data: orders,
      count: orderCount,
      error: ordersError,
    } = await supabaseAdmin
      .from("orders")
      .select("id, status, created_at", { count: "exact" })
      .gte("created_at", since)
      .in("status", ["paid", "shipped", "delivered", "packed"]);
    if (ordersError) throw ordersError;
    if (!completeQueryRows(orders ?? [], orderCount)) {
      throw new Error("Paid-order query was truncated; refusing a partial popularity claim");
    }
    const orderIds = ((orders ?? []) as PaidOrderRow[])
      .map((order) => order.id)
      .filter((id): id is string => Boolean(id));
    if (orderIds.length === 0) {
      const empty = new Set<string>();
      cache = { key: cacheKey, expiresAt: Date.now() + TTL_MS, ids: empty };
      return empty;
    }

    const {
      data: items,
      count: itemCount,
      error: itemsError,
    } = await supabaseAdmin
      .from("order_items")
      .select("order_id, quantity, variant_id, product_variants:variant_id(product_id)", {
        count: "exact",
      })
      .in("order_id", orderIds);
    if (itemsError) throw itemsError;
    if (!completeQueryRows(items ?? [], itemCount)) {
      throw new Error("Order-item query was truncated; refusing a partial popularity claim");
    }

    const paidOrderIds = new Set<string>(orderIds);
    const itemsByProduct = new Map<string, BestSellerOrderItem[]>();
    for (const it of (items ?? []) as BestSellerOrderItem[]) {
      const pid = it.product_variants?.product_id;
      if (!pid) continue;
      const productItems = itemsByProduct.get(pid) ?? [];
      productItems.push(it);
      itemsByProduct.set(pid, productItems);
    }
    const totals = new Map(
      [...itemsByProduct.entries()].map(([pid, productItems]) => [
        pid,
        sumPaidProductUnits(productItems, paidOrderIds),
      ]),
    );

    // Spec 015 T081 — popularity needs a sales floor. Products below
    // store_settings.min_badge_paid_units never earn the badge, however
    // they rank. Default 10; a read failure keeps the default (fail-open
    // to the documented floor, never to zero).
    let minUnits = DEFAULT_MIN_BADGE_PAID_UNITS;
    try {
      const { data: settings } = await supabaseAdmin
        .from("store_settings")
        .select("min_badge_paid_units")
        .limit(1)
        .maybeSingle();
      const configured = Number((settings as any)?.min_badge_paid_units);
      if (Number.isFinite(configured) && configured > 0) minUnits = Math.floor(configured);
    } catch {
      /* default stands */
    }
    const ranked = [...totals.entries()]
      .filter(([, units]) => meetsBestSellerThreshold(units, minUnits))
      .sort((a, b) => b[1] - a[1]);
    const cutoff = Math.max(minProducts, Math.ceil(ranked.length * (topPercent / 100)));
    const ids = new Set(ranked.slice(0, cutoff).map(([id]) => id));

    cache = { key: cacheKey, expiresAt: Date.now() + TTL_MS, ids };
    return ids;
  } catch (e) {
    console.warn("[store-badges] computeBestSellerIds failed:", (e as Error).message);
    return new Set<string>();
  }
}

/**
 * Sum SELLABLE variant units; null if the variants array is missing.
 *
 * This used to sum `stock`, which is on-hand quantity, not what a customer can
 * buy — `reserved` units are already promised to somebody else's pending order.
 * A product with every unit reserved therefore advertised "Low stock" (or worse,
 * looked buyable) while the reservation guard would refuse the add.
 *
 * Delegates to `sumAvailable` so availability has exactly one definition; see
 * src/lib/store-availability.ts for why the server publishes the number instead
 * of each surface re-deriving it.
 */
export function sumStock(
  variants: Array<{ stock?: number | null; reserved?: number | null; available?: number | null }> | null | undefined,
): number | null {
  if (!variants) return null;
  return sumAvailable(variants);
}
