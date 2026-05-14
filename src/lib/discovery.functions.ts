import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  buildSections,
  deterministicHeadline,
  enrichSessions,
  type DiscoverySession,
  type Section,
  type UserContext,
} from "@/lib/discovery-grouping";

const inputSchema = z.object({
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
});

export type DiscoveryFeed = {
  sections: Section[];
  headline: string;
  totals: {
    upcoming: number;
    nearby_5km: number;
    starting_soon: number;
    tonight: number;
  };
};

/**
 * Smart discovery feed for the Home tab. Fetches upcoming sessions, joins
 * live participant counts, computes distance from the viewer, and assembles
 * the 18 grouped rails.
 */
export const getDiscoveryFeed = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => inputSchema.parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const now = new Date();
    const horizonIso = new Date(now.getTime() + 30 * 86_400_000).toISOString();

    // Sessions in the next 30 days
    const sessionsRes = await supabase
      .from("sessions")
      .select(
        "id,title,description,venue_name,venue_address,start_at,end_at,capacity,fee_cents,currency,status,sport_id,host_id,lat,lng,min_skill,gender,play_format,visibility,recurrence_rule,sports(name,slug)",
      )
      .gte("start_at", new Date(now.getTime() - 30 * 60_000).toISOString())
      .lte("start_at", horizonIso)
      .neq("status", "cancelled")
      .order("start_at", { ascending: true })
      .limit(200);

    const rawSessions: DiscoverySession[] = (sessionsRes.data ?? []) as any;
    const sessionIds = rawSessions.map((s) => s.id);

    // Live joined counts in one query
    const joinedCounts = new Map<string, number>();
    if (sessionIds.length > 0) {
      const partsRes = await supabase
        .from("session_participants")
        .select("session_id,status")
        .in("session_id", sessionIds)
        .in("status", ["joined", "attended"]);
      for (const row of partsRes.data ?? []) {
        joinedCounts.set(row.session_id, (joinedCounts.get(row.session_id) ?? 0) + 1);
      }
    }

    const withCounts = rawSessions.map((s) => ({
      ...s,
      joined_count: joinedCounts.get(s.id) ?? 0,
    }));

    // Learn user preferences from the last 60 days of joined sessions
    const sinceIso = new Date(now.getTime() - 60 * 86_400_000).toISOString();
    const myJoinsRes = await supabase
      .from("session_participants")
      .select("session_id,joined_at,sessions(sport_id,venue_name,start_at)")
      .eq("user_id", userId)
      .in("status", ["joined", "attended"])
      .gte("joined_at", sinceIso)
      .limit(100);

    const sportFreq = new Map<string, number>();
    const venueFreq = new Map<string, number>();
    const hourFreq = new Map<number, number>();
    for (const row of (myJoinsRes.data ?? []) as any[]) {
      const sess = row.sessions;
      if (!sess) continue;
      if (sess.sport_id) sportFreq.set(sess.sport_id, (sportFreq.get(sess.sport_id) ?? 0) + 1);
      if (sess.venue_name) venueFreq.set(sess.venue_name, (venueFreq.get(sess.venue_name) ?? 0) + 1);
      if (sess.start_at) {
        const h = new Date(sess.start_at).getHours();
        hourFreq.set(h, (hourFreq.get(h) ?? 0) + 1);
      }
    }
    const top = <K,>(m: Map<K, number>, n = 5) =>
      [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);

    // Detect barakah mode
    const ppRes = await supabase
      .from("profiles_private")
      .select("prayer_streak_optin")
      .eq("id", userId)
      .maybeSingle();

    const ctx: UserContext = {
      lat: data.lat ?? null,
      lng: data.lng ?? null,
      favoriteSportIds: top(sportFreq, 5) as string[],
      favoriteVenues: top(venueFreq, 5) as string[],
      preferredHours: top(hourFreq, 5) as number[],
      barakahMode: !!ppRes.data?.prayer_streak_optin,
    };

    const enriched = enrichSessions(withCounts, ctx, now);
    const sections = buildSections(enriched, ctx, now);

    // Hybrid headline: try AI for one snappy line, fall back to deterministic.
    let headline = deterministicHeadline(ctx, enriched, now);
    try {
      const ai = await aiHeadline(ctx, enriched, now);
      if (ai) headline = ai;
    } catch {
      /* keep deterministic fallback */
    }

    const tonight = enriched.filter((s) => {
      const start = new Date(s.start_at);
      return start.toDateString() === now.toDateString() && start.getHours() >= 16;
    }).length;

    const totals = {
      upcoming: enriched.length,
      nearby_5km: enriched.filter((s) => (s.distance_km ?? 99) <= 5).length,
      starting_soon: enriched.filter((s) => s.energy_tags?.includes("starting_soon")).length,
      tonight,
    };

    return { sections, headline, totals } satisfies DiscoveryFeed;
  });

/**
 * One-line personalized headline via Lovable AI Gateway. Bounded to 2s so a
 * slow model never blocks the feed; caller catches and falls back.
 */
async function aiHeadline(
  ctx: UserContext,
  enriched: DiscoverySession[],
  now: Date,
): Promise<string | null> {
  const apiKey = process.env.LOVABLE_API_KEY;
  if (!apiKey) return null;
  if (enriched.length === 0) return null;

  const summary = {
    now: now.toISOString(),
    favoriteSports: ctx.favoriteSportIds.length,
    barakahMode: ctx.barakahMode,
    nearby5: enriched.filter((s) => (s.distance_km ?? 99) <= 5).length,
    startingSoon: enriched.filter((s) => s.energy_tags?.includes("starting_soon")).length,
    almostFull: enriched.filter((s) => s.energy_tags?.includes("almost_full")).length,
    sample: enriched.slice(0, 6).map((s) => ({
      sport: s.sports?.name,
      venue: s.venue_name,
      starts_in_min: Math.round((new Date(s.start_at).getTime() - now.getTime()) / 60_000),
      distance_km: s.distance_km,
      spots_left: (s.capacity ?? 0) - (s.joined_count ?? 0),
    })),
  };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2000);
  try {
    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash-lite",
        messages: [
          {
            role: "system",
            content:
              "You write a single short hype line (max 12 words) for a sports community app's home screen. Energetic, concrete, no emojis, no quotes. Reference real numbers from the data when useful.",
          },
          { role: "user", content: JSON.stringify(summary) },
        ],
      }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as any;
    const text = json?.choices?.[0]?.message?.content?.trim();
    if (!text) return null;
    // strip surrounding quotes the model sometimes adds
    return text.replace(/^["']|["']$/g, "").slice(0, 120);
  } finally {
    clearTimeout(timer);
  }
}
