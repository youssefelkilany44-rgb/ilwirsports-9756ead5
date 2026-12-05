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

  // Popularity truth lives in refresh_store_best_sellers (distinct buyers, free
  // claims separate, test accounts excluded). When that cache is missing or
  // stale there is nothing honest to show, so show no badge rather than
  // recompute with older, looser rules.
  console.warn("[store-badges] best-seller cache unavailable or stale; showing no popularity badge");
  cache = { key: cacheKey, expiresAt: Date.now() + TTL_MS, ids: new Set<string>() };
  return cache.ids;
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
