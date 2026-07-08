import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Smart discovery feed: pulls a generous window of upcoming sessions plus
 * the signals (joined counts, friend joins/names, view velocity, prefs,
 * prayer streak for barakah rails) the client needs to bucket them into
 * rails. Falls back gracefully on any optional table missing.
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
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000)
      .toISOString()
      .slice(0, 10);

    const [sessionsRes, prefsRes, followsRes, viewsRes, prayerRes] =
      await Promise.all([
        supabase
          .from("sessions")
          .select(
            "id,title,venue_name,venue_address,city,start_at,capacity,fee_cents,currency,status,sport_id,host_id,lat,lng,min_skill,play_format,joins_locked,visibility,access,venue_type,sports(name,slug)",
          )
          .gte("start_at", nowIso)
          .lte("start_at", monthIso)
          .neq("status", "cancelled")
          .order("start_at", { ascending: true })
          .limit(120),
        supabase
          .from("user_sport_prefs")
          .select("*")
          .eq("user_id", userId)
          .maybeSingle(),
        supabase.from("user_follows").select("followed_id").eq("follower_id", userId),
        supabase
          .from("session_views")
          .select("session_id")
          .gte("viewed_at", sixHoursAgoIso)
          .limit(2000),
        supabase
          .from("prayer_logs")
          .select("prayer_date")
          .eq("user_id", userId)
          .gte("prayer_date", sevenDaysAgo),
      ]);

    const rawSessions = sessionsRes.data ?? [];
    const sessionIds = rawSessions.map((s: any) => s.id);

    // Enrich session rows with host display info so Home "Recommended For You"
    // / AI-picks cards render the same host row (name, tier, verified tick) as
    // the sessions list. Presentation-only — no ranking changes.
    const hostIds = Array.from(
      new Set(rawSessions.map((s: any) => s?.host_id).filter(Boolean)),
    ) as string[];
    const hostMap: Record<
      string,
      { name: string | null; avatar: string | null; tier: string | null; verified: boolean }
    > = {};
    if (hostIds.length) {
      const { data: hostRows } = await supabase
        .from("profiles")
        .select("id,display_name,username,avatar_url,display_tier,is_verified")
        .in("id", hostIds);
      for (const p of hostRows ?? []) {
        hostMap[(p as any).id] = {
          name: (p as any).display_name ?? (p as any).username ?? null,
          avatar: (p as any).avatar_url ?? null,
          tier: (p as any).display_tier ?? null,
          verified: !!(p as any).is_verified,
        };
      }
    }
    const sessions = rawSessions.map((s: any) => {
      const h = s?.host_id ? hostMap[s.host_id] : null;
      return {
        ...s,
        host_name: h?.name ?? null,
        host_avatar_url: h?.avatar ?? null,
        host_tier: h?.tier ?? null,
        host_is_verified: h?.verified ?? false,
      };
    });

    const followIds = new Set<string>(
      (followsRes.data ?? []).map((r: any) => r.followed_id),
    );

    let participants: { session_id: string; user_id: string }[] = [];
    if (sessionIds.length) {
      const { data: parts } = await supabase
        .from("session_participants")
        .select("session_id,user_id,status")
        .in("session_id", sessionIds)
        .in("status", ["joined", "attended"]);
      participants = (parts ?? []) as any;
    }

    const joinedCounts: Record<string, number> = {};
    const friendsJoined: Record<string, number> = {};
    const friendUserIds: Record<string, string[]> = {};
    for (const p of participants) {
      joinedCounts[p.session_id] = (joinedCounts[p.session_id] ?? 0) + 1;
      if (followIds.has(p.user_id)) {
        friendsJoined[p.session_id] = (friendsJoined[p.session_id] ?? 0) + 1;
        (friendUserIds[p.session_id] ??= []).push(p.user_id);
      }
    }

    // Resolve display names + avatars for friends shown on session cards.
    const allFriendUserIds = Array.from(
      new Set(Object.values(friendUserIds).flat()),
    );
    const friendNames: Record<string, { name: string; avatar?: string | null }> =
      {};
    if (allFriendUserIds.length) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id,display_name,avatar_url")
        .in("id", allFriendUserIds);
      for (const p of profs ?? []) {
        friendNames[(p as any).id] = {
          name: (p as any).display_name ?? "Friend",
          avatar: (p as any).avatar_url ?? null,
        };
      }
    }

    const friendsPerSession: Record<
      string,
      { name: string; avatar?: string | null }[]
    > = {};
    for (const [sid, ids] of Object.entries(friendUserIds)) {
      friendsPerSession[sid] = ids
        .slice(0, 3)
        .map((uid) => friendNames[uid])
        .filter(Boolean) as any;
    }

    const viewVelocity: Record<string, number> = {};
    for (const v of viewsRes.data ?? []) {
      viewVelocity[v.session_id] = (viewVelocity[v.session_id] ?? 0) + 1;
    }

    const prayerDays = new Set<string>(
      (prayerRes.data ?? []).map((r: any) => r.prayer_date),
    );
    const prayerStreak = prayerDays.size; // unique days logged in last 7

    return {
      sessions,
      prefs: prefsRes.data ?? null,
      joinedCounts,
      friendsJoined,
      friendsPerSession,
      viewVelocity,
      prayerStreak,
      area: data.area,
      geo:
        data.lat != null && data.lng != null
          ? { lat: data.lat, lng: data.lng }
          : null,
    };
  });
