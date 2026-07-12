/**
 * Server-only helper: enrich a list of session rows with a `venue_badge`
 * computed from venues + activity counts. Anonymous-safe — uses the caller's
 * supabase client (publishable key + RPC granted to PUBLIC).
 *
 * Failure-safe: if the venues query or activity-count RPC fails (network,
 * permission, schema drift), we log and degrade gracefully — every row gets
 * `venue_badge: null` rather than throwing. The session list always loads.
 */
import { classifyVenueBadge, type VenueBadgeKind } from "@/lib/venues-utils";

export type VenueSocialProof = {
  session_count: number;
  favorite_count: number;
  recent_session_count: number;
} | null;

export async function attachVenueBadges<
  T extends { venue_id?: string | null; sport_id?: string | null },
>(
  supabase: any,
  rows: T[],
): Promise<
  (T & {
    venue_badge: VenueBadgeKind;
    venue_social?: VenueSocialProof;
    venue_badge_fallback?: boolean;
  })[]
> {
  if (!rows.length) return rows.map((r) => ({ ...r, venue_badge: null, venue_social: null }));

  const venueIds = Array.from(new Set(rows.map((r) => r.venue_id).filter(Boolean))) as string[];

  if (!venueIds.length) return rows.map((r) => ({ ...r, venue_badge: null, venue_social: null }));

  let venuesData: any[] = [];
  let activityData: any[] = [];
  let fallback = false;
  try {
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
    if ((venuesRes as any).error) {
      fallback = true;
      console.warn(
        "[attachVenueBadges] venues query failed, degrading:",
        (venuesRes as any).error?.message,
      );
    } else {
      venuesData = (venuesRes as any).data ?? [];
    }
    if ((activityRes as any).error) {
      fallback = true;
      console.warn(
        "[attachVenueBadges] activity RPC failed, degrading:",
        (activityRes as any).error?.message,
      );
    } else {
      activityData = (activityRes as any).data ?? [];
    }
  } catch (err) {
    console.warn("[attachVenueBadges] unexpected error, degrading:", err);
    return rows.map((r) => ({
      ...r,
      venue_badge: null,
      venue_social: null,
      venue_badge_fallback: true,
    }));
  }

  const meta: Record<
    string,
    { popularity_score: number; source: "seed" | "host"; featured: boolean; verified: boolean }
  > = {};
  for (const v of venuesData) {
    meta[v.id] = {
      popularity_score: Number(v.popularity_score ?? 0),
      source: (v.source as "seed" | "host") ?? "host",
      featured: !!v.featured,
      verified: !!v.verified,
    };
  }
  const activity: Record<string, any> = {};
  for (const a of activityData) activity[a.venue_id] = a;

  return rows.map((r) => {
    let venue_badge: VenueBadgeKind = null;
    let venue_social: VenueSocialProof = null;
    if (r.venue_id && meta[r.venue_id]) {
      const m = meta[r.venue_id];
      const a = activity[r.venue_id] ?? {};
      const session_count = Number(a.session_count ?? 0);
      const favorite_count = Number(a.favorite_count ?? 0);
      const recent_session_count = Number(a.recent_session_count ?? 0);
      venue_badge = classifyVenueBadge({
        popularity_score: m.popularity_score,
        source: m.source,
        featured: m.featured,
        verified: m.verified,
        session_count,
        booking_count: Number(a.booking_count ?? 0),
        attendance_count: Number(a.attendance_count ?? 0),
        favorite_count,
        recent_session_count,
        repeat_host_count: Number(a.repeat_host_count ?? 0),
      });
      if (session_count > 0 || favorite_count > 0 || recent_session_count > 0) {
        venue_social = { session_count, favorite_count, recent_session_count };
      }
    }
    return { ...r, venue_badge, venue_social, ...(fallback ? { venue_badge_fallback: true } : {}) };
  });
}
