import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getHomeFeed = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const nowIso = new Date().toISOString();
    const weekIso = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();

    const [
      sessionsRes,
      clubsRes,
      productsRes,
      sponsorsRes,
      whatsappRes,
      profileRes,
      myJoinsRes,
      mvpRes,
      tournamentRes,
    ] = await Promise.all([
      supabase
        .from("sessions")
        .select(
          "id,title,venue_name,venue_address,start_at,capacity,fee_cents,currency,status,sport_id,sports(name,slug)"
        )
        .gte("start_at", nowIso)
        .neq("status", "cancelled")
        .order("start_at", { ascending: true })
        .limit(8),
      supabase
        .from("clubs")
        .select("id,name,logo_url,banner_url,region,member_count,sports(name)")
        .order("featured", { ascending: false })
        .order("member_count", { ascending: false })
        .limit(8),
      supabase
        .from("products")
        .select("id,slug,title,price_cents,currency,product_images(url,position)")
        .eq("is_active", true)
        .order("created_at", { ascending: false })
        .limit(4),
      supabase
        .from("sponsors")
        .select("id,name,logo_url,website,tier")
        .eq("active", true)
        .eq("homepage_visible", true)
        .order("sort_order", { ascending: true })
        .limit(8),
      supabase
        .from("whatsapp_groups")
        .select("id,name,region,members_estimate,verified,invite_url")
        .order("verified", { ascending: false })
        .order("members_estimate", { ascending: false })
        .limit(5),
      supabase.from("profiles").select("display_name").eq("id", userId).maybeSingle(),
      supabase
        .from("session_participants")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .in("status", ["joined", "attended"]),
      supabase
        .from("tournament_matches")
        .select("id", { count: "exact", head: true })
        .eq("mvp_user_id", userId),
      supabase
        .from("tournaments")
        .select("id,name,starts_at,banner_url")
        .gte("starts_at", nowIso)
        .lte("starts_at", weekIso)
        .order("starts_at", { ascending: true })
        .limit(1)
        .maybeSingle(),
    ]);

    // live sessions = starting within next 90 minutes
    const cutoff = Date.now() + 90 * 60 * 1000;
    const sessions = sessionsRes.data ?? [];
    const live = sessions.filter((s: any) => new Date(s.start_at).getTime() <= cutoff);

    // Compute joinedCounts for these sessions so the Live-Near-You card and
    // home rails can size capacity bars / "almost full" chips against real data.
    const sessionIds = sessions.map((s: any) => s.id).filter(Boolean);
    const joinedCounts: Record<string, number> = {};
    if (sessionIds.length > 0) {
      const { data: parts } = await supabase
        .from("session_participants")
        .select("session_id")
        .in("session_id", sessionIds)
        .in("status", ["joined", "attended"]);
      for (const p of parts ?? []) {
        const sid = (p as any).session_id as string;
        if (sid) joinedCounts[sid] = (joinedCounts[sid] ?? 0) + 1;
      }
    }

    // User discovery prefs (just the radius — the rest is handled in DiscoveryFeed).
    const { data: prefsRow } = await supabase
      .from("discovery_prefs")
      .select("preferred_distance_km")
      .eq("user_id", userId)
      .maybeSingle();

    return {
      sessions,
      joinedCounts,
      preferredDistanceKm:
        typeof prefsRow?.preferred_distance_km === "number"
          ? prefsRow.preferred_distance_km
          : null,
      liveCount: live.length,
      liveSessionId: live[0]?.id ?? null,
      clubs: clubsRes.data ?? [],
      products: productsRes.data ?? [],
      sponsors: sponsorsRes.data ?? [],
      whatsapp: whatsappRes.data ?? [],
      profile: profileRes.data ?? null,
      stats: {
        sessions: myJoinsRes.count ?? 0,
        mvps: mvpRes.count ?? 0,
      },
      featuredTournament: tournamentRes.data ?? null,
    };
  });
