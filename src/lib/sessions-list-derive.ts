/**
 * The `/sessions` list derivation, as pure functions (022 / lane SE / T020).
 *
 * These used to live inline inside `SessionsPage` in
 * `src/routes/_tabs.sessions.tsx`. That made three things impossible:
 *
 *   1. **Testing them.** "The filter is pure and memoised" is only a
 *      provable claim if the pure part is exported. See
 *      `src/test/022-se-sessions-filter-perf.test.tsx`.
 *   2. **Injecting the clock.** The hosting sub-tab floats live sessions to
 *      the top by comparing against "now". Called inline it had to read
 *      `Date.now()` itself, which differs between the server render and
 *      the first client render — hence the `mounted` hydration flag. With
 *      `now` as a parameter the caller decides, and `null` means "not
 *      mounted: skip the live-first partition", which is the same
 *      SSR-stable behaviour without a flag the derivation has to know about.
 *   3. **Deferring the work.** A tab click had to re-run the filter and the
 *      sort synchronously in the same render that painted the tab's own
 *      active state. Split out, the route can feed the derivation a
 *      *deferred* sub-tab: the pill paints from the real `subTab` and the
 *      list re-derives in an interruptible render.
 *
 * Everything here is pure: no clock, no I/O, no React, and no input is
 * mutated. Callers own the memoisation.
 */

import { singleVisibleSeriesOccurrence } from "@/lib/session-series-visibility";

/** The subset of the filter sheet that the nearby derivation reads. */
export interface SessionListFilter {
  skill: string;
  gender: string;
  visibility: string;
  barakah: boolean;
  liveOnly: boolean;
  sortMode: "soonest" | "nearest";
  /** Selected radius in km. Absent in unit tests that do not exercise distance. */
  radiusKm?: number;
}

/** How to order the nearby list. `subTab` is the raw sub-tab, NOT a deferred copy. */
export interface NearbyListSort {
  sortMode: "soonest" | "nearest";
  subTab: string;
  isMineTab: boolean;
  /** "Show all distances": skip the client-side radius guard. */
  ignoreRadius?: boolean;
}

/** A map pin. Coordinates are already known to exist on the source row. */
export interface SessionMapMarker {
  id: unknown;
  lat: number;
  lng: number;
  title: unknown;
  visibility: string;
}

/** The grouped payload `listMySessionsGrouped` returns. */
export type GroupedSessions = Record<string, any[]> | null | undefined;

/**
 * Filter, then sort, the nearby sessions.
 *
 * Filter first, always: the sort comparators are O(n log n) and running
 * them over rows that are about to be dropped is wasted work.
 *
 * A filter field that is unset on the row (`null` / absent) does NOT
 * exclude it — "unspecified" is not "does not match". That is what keeps a
 * session with no `min_skill` visible under a beginner-only filter.
 */
export function deriveNearbyList<T = any>(
  items: readonly T[] | null | undefined,
  filters: SessionListFilter,
  sort: NearbyListSort,
  now: number | null = null,
): T[] {
  const filtered = (items ?? []).filter((s: any) => {
    if (filters.skill !== "any" && s.min_skill && s.min_skill !== filters.skill) return false;
    if (filters.gender !== "any" && s.gender && s.gender !== "any" && s.gender !== filters.gender)
      return false;
    if (
      filters.visibility !== "any" &&
      s.visibility &&
      s.visibility !== filters.visibility
    )
      return false;
    if (filters.barakah && !s.prayer_break) return false;
    // Mirror the server's radius filter on the client so a charted row outside
    // the chosen radius (including one kept by placeholderData while the new
    // page loads) never renders. Unknown distance stays visible, matching the
    // server rule that null distance is not proof the row is outside.
    if (
      !sort.ignoreRadius &&
      typeof filters.radiusKm === "number" &&
      Number.isFinite(filters.radiusKm) &&
      typeof s.distance_km === "number" &&
      Number.isFinite(s.distance_km) &&
      s.distance_km > filters.radiusKm
    )
      return false;
    if (filters.liveOnly) {
      if (s.joined_count == null) return false;
      const cap = Math.max(1, s.capacity ?? 0);
      const taken = Math.max(0, s.joined_count);
      if (taken >= cap) return false;
    }
    return true;
  });

  let sorted = filtered;
  if (sort.sortMode === "nearest") {
    sorted = [...filtered].sort((a: any, b: any) => {
      const da = a.distance_km ?? Number.POSITIVE_INFINITY;
      const db = b.distance_km ?? Number.POSITIVE_INFINITY;
      return da - db;
    });
  }
  // Trending is a re-sort of whatever survived, by joined_count desc. It is
  // a DISCOVER tab only — Mine has its own ordering per sub-tab.
  if (!sort.isMineTab && sort.subTab === "trending") {
    sorted = [...sorted].sort((a: any, b: any) => {
      if (a.joined_count == null) return b.joined_count == null ? 0 : 1;
      if (b.joined_count == null) return -1;
      return b.joined_count - a.joined_count;
    });
  }
  return singleVisibleSeriesOccurrence(sorted as any[], now) as T[];
}

/**
 * Order the "My sessions" buckets for one sub-tab.
 *
 * `now` is injected. Pass `null` for the server render / first client
 * render: the live-first partition is skipped entirely so the two agree
 * (this is what the old `mounted` flag was protecting).
 */
export function deriveMineList<T = any>(
  grouped: GroupedSessions,
  opts: { subTab: string; now: number | null },
): T[] {
  if (!grouped) return [];

  /** Union of buckets, first occurrence wins. */
  const dedupe = (...buckets: string[]): T[] => {
    const seen = new Set<unknown>();
    const out: T[] = [];
    for (const b of buckets) {
      for (const s of (grouped[b] ?? []) as T[]) {
        if ((s as any)?.id && !seen.has((s as any).id)) {
          seen.add((s as any).id);
          out.push(s);
        }
      }
    }
    return out;
  };

  if (opts.subTab === "hosting") {
    // Live first, then soonest upcoming. Past hosted sessions are not in
    // this bucket — the server fn moved them to History.
    const now = opts.now;
    const rows = ((grouped.hosting ?? []) as any[]).map((s) => ({ ...s, is_host: true }));
    const isLive = (s: any) => {
      if (now === null) return false;
      const start = new Date(s.start_at).getTime();
      const end = s.end_at ? new Date(s.end_at).getTime() : start + 3 * 60 * 60 * 1000;
      return now >= start && now <= end;
    };
    const visible = singleVisibleSeriesOccurrence(rows, now);
    return [...visible].sort((a: any, b: any) => {
      const la = isLive(a) ? 0 : 1;
      const lb = isLive(b) ? 0 : 1;
      if (la !== lb) return la - lb;
      return new Date(a.start_at).getTime() - new Date(b.start_at).getTime();
    });
  }

  if (opts.subTab === "history") {
    // History is a timeline: newest session date first regardless of status.
    // Grouping all cancellations ahead of completed games made July appear
    // before newer October/November games and confused returning players.
    const merged = dedupe("completed", "archived");
    const sessionTime = (s: any) => {
      const end = Date.parse(s.end_at ?? "");
      if (Number.isFinite(end)) return end;
      const start = Date.parse(s.start_at ?? "");
      return Number.isFinite(start) ? start : Number.NEGATIVE_INFINITY;
    };
    return [...merged].sort((a: any, b: any) => {
      const byTime = sessionTime(b) - sessionTime(a);
      // Both invalid dates produce NaN; preserve original relative order.
      return Number.isNaN(byTime) ? 0 : byTime;
    });
  }

  // "active" (and the default): joined active + upcoming + invited.
  // The host must see their ongoing/upcoming session even when they have no participant row.
  // hosting is already owner-scoped by the authenticated server function.
  return singleVisibleSeriesOccurrence(dedupe("active", "upcoming", "hosting", "invited") as any[], opts.now) as T[];
}

/**
 * Only pass real, in-range coordinates to Leaflet. One malformed imported
 * venue or stale geocode must not crash the entire hosted/discovery map.
 * A session without a valid location stays in its list, never as a fake pin.
 */
export function deriveMapMarkers<T = any>(list: readonly T[] | null | undefined): SessionMapMarker[] {
  return (list ?? [])
    .filter((s: any) =>
      typeof s.lat === "number" &&
      Number.isFinite(s.lat) &&
      Math.abs(s.lat) <= 90 &&
      typeof s.lng === "number" &&
      Number.isFinite(s.lng) &&
      Math.abs(s.lng) <= 180,
    )
    .map((s: any) => ({
      id: s.id,
      lat: s.lat,
      lng: s.lng,
      title: s.title,
      visibility: (s.visibility ?? "public") as string,
    }));
}

/**
 * Whether the empty state should offer a radius-recovery action ("Widen" /
 * "Show all distances"). Issue #644: never offer it when the server reports
 * that no upcoming session exists site-wide, when the visitor already widened
 * to all distances, or when the page is complete and proved nothing lies
 * outside the radius — tapping it then looked dead because nothing could change.
 */
export function shouldOfferRadiusRecovery(opts: {
  radiusKm?: number | null;
  ignoreRadius?: boolean;
  hasAnyUpcoming?: boolean | null;
  radiusRecovery?: { beyondCount: number | null; complete: boolean } | null;
}): boolean {
  const { radiusKm, ignoreRadius, hasAnyUpcoming, radiusRecovery } = opts;
  if (radiusKm == null || !Number.isFinite(radiusKm)) return false;
  if (ignoreRadius) return false;
  if (hasAnyUpcoming === false) return false;
  if (!radiusRecovery) return false;
  if (radiusRecovery.complete && radiusRecovery.beyondCount === 0) return false;
  return true;
}
