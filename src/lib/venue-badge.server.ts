/**
 * Server-only helper: enrich a list of session rows with a `venue_badge`
 * computed from venues + activity counts. Anonymous-safe — uses the caller's
 * supabase client (publishable key + RPC granted to PUBLIC).
 */
import { classifyVenueBadge, type VenueBadgeKind } from "@/lib/venues-utils";

export async function attachVenueBadges<T extends { venue_id?: string | null; sport_id?: string | null }>(
  supabase: any,
  rows: T[],
): Promise<(T & { venue_badge: VenueBadgeKind })[]> {
  if (!rows.length) return rows.map((r) => ({ ...r, venue_badge: null }));

  const venueIds = Array.from(
    new Set(rows.map((r) => r.venue_id).filter(Boolean)),
  ) as string[];

  if (!venueIds.length) return rows.map((r) => ({ ...r, venue_badge: null }));

  const [venuesRes, activityRes] = await Promise.all([
    supabase
      .from("venues")
      .select("id,popularity_score,source,featured,verified")
      .in("id", venueIds),
    supabase.rpc("get_venue_activity_counts", {
      _venue_ids: venueIds,
      _sport_id: null,
    }),
  ]);

  const meta: Record<string, { popularity_score: number; source: "seed" | "host"; featured: boolean; verified: boolean }> = {};
  for (const v of (venuesRes as any).data ?? []) {
    meta[v.id] = {
      popularity_score: Number(v.popularity_score ?? 0),
      source: (v.source as "seed" | "host") ?? "host",
      featured: !!v.featured,
      verified: !!v.verified,
    };
  }
  const activity: Record<string, any> = {};
  for (const a of (activityRes as any).data ?? []) activity[a.venue_id] = a;

  return rows.map((r) => {
    let venue_badge: VenueBadgeKind = null;
    if (r.venue_id && meta[r.venue_id]) {
      const m = meta[r.venue_id];
      const a = activity[r.venue_id] ?? {};
      venue_badge = classifyVenueBadge({
        popularity_score: m.popularity_score,
        source: m.source,
        featured: m.featured,
        verified: m.verified,
        session_count: Number(a.session_count ?? 0),
        booking_count: Number(a.booking_count ?? 0),
        attendance_count: Number(a.attendance_count ?? 0),
        favorite_count: Number(a.favorite_count ?? 0),
        recent_session_count: Number(a.recent_session_count ?? 0),
        repeat_host_count: Number(a.repeat_host_count ?? 0),
      });
    }
    return { ...r, venue_badge };
  });
}
