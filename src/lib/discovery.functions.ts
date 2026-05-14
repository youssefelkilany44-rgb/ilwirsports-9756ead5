import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Smart discovery feed: pulls a generous window of upcoming sessions plus
 * the signals (joined counts, friend joins, view velocity, prefs, recent
 * profile activity) the client needs to bucket them into rails.
 *
 * Falls back gracefully on any optional table missing — never throws on
 * absent prefs / follows / views rows. Geo is sent from the client.
 */
export const getDiscoveryFeed = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => {
    const x = (d ?? {}) as Record<string, unknown>;
    const lat = typeof x.lat === "number" ? x.lat : null;
    const lng = typeof x.lng === "number" ? x.lng : null;
    const area = typeof x.area === "string" ? x.area : null;
    return { lat, lng, area };
  })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const nowIso = new Date().toISOString();
    const monthIso = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
    const sixHoursAgoIso = new Date(Date.now() - 6 * 3600 * 1000).toISOString();

    const [sessionsRes, prefsRes, followsRes, viewsRes] = await Promise.all([
      supabase
        .from("sessions")
        .select(
          "id,title,venue_name,venue_address,start_at,capacity,fee_cents,currency,status,sport_id,lat,lng,min_skill,play_format,sports(name,slug)",
        )
        .gte("start_at", nowIso)
        .lte("start_at", monthIso)
        .neq("status", "cancelled")
        .order("start_at", { ascending: true })
        .limit(120),
      supabase.from("user_sport_prefs").select("*").eq("user_id", userId).maybeSingle(),
      supabase.from("user_follows").select("followed_id").eq("follower_id", userId),
      supabase
        .from("session_views")
        .select("session_id")
        .gte("viewed_at", sixHoursAgoIso)
        .limit(2000),
    ]);

    const sessions = sessionsRes.data ?? [];
    const sessionIds = sessions.map((s: any) => s.id);

    // Pull joined counts + friend joins in a single follow-up query.
    let participants: { session_id: string; user_id: string }[] = [];
    if (sessionIds.length) {
      const { data: parts } = await supabase
        .from("session_participants")
        .select("session_id,user_id,status")
        .in("session_id", sessionIds)
        .in("status", ["joined", "attended"]);
      participants = (parts ?? []) as any;
    }

    const followIds = new Set<string>(
      (followsRes.data ?? []).map((r: any) => r.followed_id),
    );

    const joinedCounts: Record<string, number> = {};
    const friendsJoined: Record<string, number> = {};
    for (const p of participants) {
      joinedCounts[p.session_id] = (joinedCounts[p.session_id] ?? 0) + 1;
      if (followIds.has(p.user_id)) {
        friendsJoined[p.session_id] = (friendsJoined[p.session_id] ?? 0) + 1;
      }
    }

    const viewVelocity: Record<string, number> = {};
    for (const v of viewsRes.data ?? []) {
      viewVelocity[v.session_id] = (viewVelocity[v.session_id] ?? 0) + 1;
    }

    return {
      sessions,
      prefs: prefsRes.data ?? null,
      joinedCounts,
      friendsJoined,
      viewVelocity,
      area: data.area,
      geo: data.lat != null && data.lng != null ? { lat: data.lat, lng: data.lng } : null,
    };
  });
