// Pure bucket-ranking helpers for the venue picker.
// Extracted from VenuePickerSheet so the ordering contract can be unit-tested
// independently. Each bucket sorts by a DISTINCT signal and cascades exclusion
// from prior buckets so a venue appears in at most one curated section.
import type { VenueRow } from "@/lib/venues-utils";

export type BucketKey =
  | "nearby"
  | "trending"
  | "community"
  | "featured"
  | "host"
  | "popular";

export type BucketResult = {
  nearby: VenueRow[];
  trending: VenueRow[];
  community: VenueRow[];
  featured: VenueRow[];
  host: VenueRow[];
  popular: VenueRow[];
};

export type BucketOptions = {
  /** Already-personal (favorites/myVenues/recents) ids to exclude up-front. */
  excludedIds?: Set<string>;
  /** Caller geo present — controls whether nearby bucket fills. */
  geo?: boolean;
  /** Per-bucket cap. */
  limit?: number;
  /**
   * When true, curated buckets left empty by strict signal thresholds are
   * back-filled from the top of `rankedAll` so the venue picker never opens
   * empty in markets where signal rollups (favorites/sessions) haven't
   * landed yet. Cascade exclusion is preserved — each venue still claims
   * exactly one bucket.
   */
  ensureFilled?: boolean;
};


/**
 * Compute curated venue buckets from a ranked venue list.
 *
 * Distinct sort key per bucket:
 *  - nearby   → distance ≤ 25km (already sorted by `rankedAll`)
 *  - trending → recent_session_count desc (last 7d)
 *  - community → favorite_count desc
 *  - featured → featured flag, then popularity_score desc
 *  - host     → repeat_host_count desc, then session_count desc
 *  - popular  → session_count desc, then popularity_score desc
 */
export function computeVenueBuckets(
  rankedAll: VenueRow[],
  opts: BucketOptions = {},
): BucketResult {
  const excludedIds = opts.excludedIds ?? new Set<string>();
  const geo = opts.geo ?? false;
  const limit = opts.limit ?? 4;

  const nearby = geo
    ? rankedAll
        .filter(
          (v) =>
            v.distance_km != null &&
            v.distance_km <= 25 &&
            !excludedIds.has(v.id),
        )
        .slice(0, 5)
    : [];
  const nearbyIds = new Set(nearby.map((v) => v.id));

  const trending = rankedAll
    .filter(
      (v) =>
        (v.recent_session_count ?? 0) >= 1 &&
        !excludedIds.has(v.id) &&
        !nearbyIds.has(v.id),
    )
    .sort(
      (a, b) => (b.recent_session_count ?? 0) - (a.recent_session_count ?? 0),
    )
    .slice(0, limit);
  const trendingIds = new Set(trending.map((v) => v.id));

  const community = rankedAll
    .filter(
      (v) =>
        (v.favorite_count ?? 0) >= 1 &&
        !excludedIds.has(v.id) &&
        !nearbyIds.has(v.id) &&
        !trendingIds.has(v.id),
    )
    .sort((a, b) => (b.favorite_count ?? 0) - (a.favorite_count ?? 0))
    .slice(0, limit);
  const communityIds = new Set(community.map((v) => v.id));

  const featured = rankedAll
    .filter(
      (v) =>
        (v.featured === true || (v.popularity_score ?? 0) >= 80) &&
        !excludedIds.has(v.id) &&
        !nearbyIds.has(v.id) &&
        !trendingIds.has(v.id) &&
        !communityIds.has(v.id),
    )
    .sort((a, b) => {
      const fa = a.featured === true ? 1 : 0;
      const fb = b.featured === true ? 1 : 0;
      if (fa !== fb) return fb - fa;
      return (b.popularity_score ?? 0) - (a.popularity_score ?? 0);
    })
    .slice(0, limit);
  const featuredIds = new Set(featured.map((v) => v.id));

  const host = rankedAll
    .filter(
      (v) =>
        (v.source === "host" || (v.repeat_host_count ?? 0) >= 2) &&
        !excludedIds.has(v.id) &&
        !nearbyIds.has(v.id) &&
        !trendingIds.has(v.id) &&
        !communityIds.has(v.id) &&
        !featuredIds.has(v.id),
    )
    .sort((a, b) => {
      const ra = a.repeat_host_count ?? 0;
      const rb = b.repeat_host_count ?? 0;
      if (ra !== rb) return rb - ra;
      return (b.session_count ?? 0) - (a.session_count ?? 0);
    })
    .slice(0, limit);
  const hostIds = new Set(host.map((v) => v.id));

  const popular = rankedAll
    .filter(
      (v) =>
        !excludedIds.has(v.id) &&
        !nearbyIds.has(v.id) &&
        !trendingIds.has(v.id) &&
        !communityIds.has(v.id) &&
        !featuredIds.has(v.id) &&
        !hostIds.has(v.id) &&
        ((v.session_count ?? 0) > 0 || (v.popularity_score ?? 0) >= 40),
    )
    .sort((a, b) => {
      const sa = a.session_count ?? 0;
      const sb = b.session_count ?? 0;
      if (sa !== sb) return sb - sa;
      return (b.popularity_score ?? 0) - (a.popularity_score ?? 0);
    })
    .slice(0, limit);

  if (!opts.ensureFilled) {
    return { nearby, trending, community, featured, host, popular };
  }

  // Backfill empty buckets from the top of rankedAll while preserving
  // cascade exclusion. This guarantees the picker shows content immediately
  // for fresh markets (no favorites, no sessions yet).
  const claimed = new Set<string>([
    ...nearbyIds,
    ...trendingIds,
    ...communityIds,
    ...featuredIds,
    ...hostIds,
    ...popular.map((v) => v.id),
  ]);
  const pool = rankedAll.filter(
    (v) => !excludedIds.has(v.id) && !claimed.has(v.id),
  );
  const take = (n: number): VenueRow[] => {
    const out: VenueRow[] = [];
    while (out.length < n && pool.length > 0) {
      const v = pool.shift()!;
      claimed.add(v.id);
      out.push(v);
    }
    return out;
  };

  const featuredOut = featured.length > 0 ? featured : take(limit);
  const popularOut = popular.length > 0 ? popular : take(limit);
  const trendingOut = trending.length > 0 ? trending : take(limit);
  const communityOut = community.length > 0 ? community : take(limit);
  const hostOut = host.length > 0 ? host : take(limit);

  return {
    nearby,
    trending: trendingOut,
    community: communityOut,
    featured: featuredOut,
    host: hostOut,
    popular: popularOut,
  };
}

