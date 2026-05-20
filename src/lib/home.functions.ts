import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Home feed loader.
 *
 * Each of the parallel queries is wrapped in Promise.allSettled so that a
 * single broken table, RLS regression, or transient error never collapses
 * the entire home page. Failed slots simply return their typed empty
 * default; the UI renders the rest of the shell normally.
 */
export const getHomeFeed = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const nowIso = new Date().toISOString();
    const weekIso = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();

    // Helper: unwrap an allSettled result, returning `fallback` on rejection
    // or on Supabase's "data:null,error:non-null" shape. Logs to server for
    // observability without breaking the request.
    const safe = <T,>(
      label: string,
      r: PromiseSettledResult<{ data: T | null; error: unknown } | any>,
      fallback: T,
    ): T => {
      if (r.status === "rejected") {
        console.error(`[home-feed] ${label} rejected`, r.reason);
        return fallback;
      }
      const v = r.value as any;
      if (v && v.error) {
        console.error(`[home-feed] ${label} error`, v.error?.message ?? v.error);
        return (v.data as T) ?? fallback;
      }
      return ((v?.data as T) ?? fallback);
    };

    const results = await Promise.allSettled([
      supabase
        .from("sessions")
        .select(
          "id,title,venue_name,venue_address,lat,lng,start_at,capacity,fee_cents,currency,status,sport_id,sports(name,slug)"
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

    const sessions = safe<any[]>("sessions", results[0], []);
    const clubs = safe<any[]>("clubs", results[1], []);
    const products = safe<any[]>("products", results[2], []);
    const sponsors = safe<any[]>("sponsors", results[3], []);
    const whatsapp = safe<any[]>("whatsapp", results[4], []);
    const profile = safe<any>("profile", results[5], null);
    // For head:true count queries, the count lives on the value, not on data.
    const myJoinsCount =
      results[6].status === "fulfilled" ? Number((results[6].value as any)?.count ?? 0) : 0;
    const mvpCount =
      results[7].status === "fulfilled" ? Number((results[7].value as any)?.count ?? 0) : 0;
    const featuredTournament = safe<any>("tournament", results[8], null);

    // live sessions = starting within next 90 minutes
    const cutoff = Date.now() + 90 * 60 * 1000;
    const live = sessions.filter(
      (s: any) => s?.start_at && new Date(s.start_at).getTime() <= cutoff,
    );

    // Compute joinedCounts for these sessions. Wrapped too — a failure here
    // just means capacity chips render without "almost full" hints.
    const sessionIds = sessions.map((s: any) => s?.id).filter(Boolean);
    const joinedCounts: Record<string, number> = {};
    if (sessionIds.length > 0) {
      try {
        const { data: parts } = await supabase
          .from("session_participants")
          .select("session_id")
          .in("session_id", sessionIds)
          .in("status", ["joined", "attended"]);
        for (const p of parts ?? []) {
          const sid = (p as any).session_id as string;
          if (sid) joinedCounts[sid] = (joinedCounts[sid] ?? 0) + 1;
        }
      } catch (err) {
        console.error("[home-feed] joinedCounts error", err);
      }
    }

    return {
      sessions,
      joinedCounts,
      preferredDistanceKm: null as number | null,
      liveCount: live.length,
      liveSessionId: live[0]?.id ?? null,
      clubs,
      products,
      sponsors,
      whatsapp,
      profile,
      stats: { sessions: myJoinsCount, mvps: mvpCount },
      featuredTournament,
    };
  });

