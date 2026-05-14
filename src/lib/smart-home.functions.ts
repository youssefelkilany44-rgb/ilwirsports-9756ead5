import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Smart Home feed: pulls upcoming sessions for the next 7 days plus the
 * viewer's join history so the client can derive favorites locally and
 * rebuild every section from one payload (no N+1 queries per section).
 *
 * Returns plain DTOs only — safe for SSR / Seroval.
 */
const inputSchema = z.object({
  lat: z.number().min(-90).max(90).optional().nullable(),
  lng: z.number().min(-180).max(180).optional().nullable(),
});

export const getSmartHome = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => inputSchema.parse(input ?? {}))
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const nowIso = new Date().toISOString();
    const weekAheadIso = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
    const monthAgoIso = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();

    const [sessionsRes, joinsRes, recentRes, profileRes] = await Promise.all([
      supabase
        .from("sessions")
        .select(
          "id,title,description,venue_name,venue_address,lat,lng,start_at,end_at,capacity,fee_cents,currency,visibility,min_skill,gender,status,sport_id,play_format,recurrence_rule,sports(name,slug)",
        )
        .gte("start_at", nowIso)
        .lte("start_at", weekAheadIso)
        .neq("status", "cancelled")
        .order("start_at", { ascending: true })
        .limit(120),
      // joined counts for the candidate sessions; computed by selecting all
      // joined participants in the window and counting client-side.
      supabase
        .from("session_participants")
        .select("session_id,status")
        .gte("joined_at", monthAgoIso)
        .in("status", ["joined", "attended"]),
      // user's recent joined sport_ids → favorite sport inference
      supabase
        .from("session_participants")
        .select("sessions(sport_id,sports(slug))")
        .eq("user_id", userId)
        .in("status", ["joined", "attended"])
        .order("joined_at", { ascending: false })
        .limit(40),
      supabase.from("profiles").select("display_name").eq("id", userId).maybeSingle(),
    ]);

    const sessions = (sessionsRes.data ?? []) as any[];

    // Tally joined counts in JS (single pass).
    const joinedTally = new Map<string, number>();
    for (const row of joinsRes.data ?? []) {
      const sid = (row as any).session_id;
      if ((row as any).status !== "joined" && (row as any).status !== "attended") continue;
      joinedTally.set(sid, (joinedTally.get(sid) ?? 0) + 1);
    }

    const enriched = sessions.map((s) => ({
      ...s,
      joined_count: joinedTally.get(s.id) ?? 0,
    }));

    // Derive favorites from recent joins (top sports by frequency).
    const sportCount = new Map<string, number>();
    const slugCount = new Map<string, number>();
    for (const row of recentRes.data ?? []) {
      const sId = (row as any)?.sessions?.sport_id as string | null | undefined;
      const slug = (row as any)?.sessions?.sports?.slug as string | null | undefined;
      if (sId) sportCount.set(sId, (sportCount.get(sId) ?? 0) + 1);
      if (slug) slugCount.set(slug.toLowerCase(), (slugCount.get(slug.toLowerCase()) ?? 0) + 1);
    }
    const favoriteSportIds = [...sportCount.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([k]) => k);
    const favoriteSportSlugs = [...slugCount.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([k]) => k);

    // Live count = sessions starting in the next 90 minutes.
    const cutoff = Date.now() + 90 * 60 * 1000;
    const live = enriched.filter((s) => new Date(s.start_at).getTime() <= cutoff);

    return {
      sessions: enriched,
      liveCount: live.length,
      liveSessionId: live[0]?.id ?? null,
      prefs: {
        favoriteSportIds,
        favoriteSportSlugs,
      },
      profile: profileRes.data ?? null,
    };
  });
