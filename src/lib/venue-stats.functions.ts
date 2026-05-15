/**
 * Venue live stats — real, deterministic counts only.
 *
 * Sessions are matched by lat/lng proximity (≈100m bounding box) since
 * the `sessions` table stores coordinates rather than a venue_id FK.
 * If we have no signal, we return zeros and the UI hides the chip —
 * NEVER fabricate stats.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const InputSchema = z.object({
  lat: z.number().gte(-90).lte(90),
  lng: z.number().gte(-180).lte(180),
  sportId: z.string().uuid().nullable().optional(),
});

export type VenueLiveStats = {
  sessionsThisMonth: number;
  upcomingSessions: number;
  popularity: "quiet" | "active" | "trending" | null;
  topSportName: string | null;
};

export const getVenueLiveStatsFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => InputSchema.parse(d))
  .handler(async ({ data }): Promise<VenueLiveStats> => {
    const delta = 0.001; // ≈110m at equator — tight match for "this venue"
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString();

    let q = supabaseAdmin
      .from("sessions")
      .select("id, sport_id, start_at, sports(name)", { count: "exact" })
      .gte("lat", data.lat - delta)
      .lte("lat", data.lat + delta)
      .gte("lng", data.lng - delta)
      .lte("lng", data.lng + delta)
      .gte("start_at", monthStart)
      .lt("start_at", monthEnd)
      .neq("status", "cancelled");

    if (data.sportId) q = q.eq("sport_id", data.sportId);

    const { data: rows, count } = await q.limit(200);
    const sessionsThisMonth = count ?? rows?.length ?? 0;

    const upcoming =
      (rows ?? []).filter((r: any) => new Date(r.start_at) > now).length;

    // Popularity buckets — conservative, transparent thresholds.
    let popularity: VenueLiveStats["popularity"] = null;
    if (sessionsThisMonth >= 12) popularity = "trending";
    else if (sessionsThisMonth >= 4) popularity = "active";
    else if (sessionsThisMonth >= 1) popularity = "quiet";

    // Top sport at this spot (only if not filtered).
    let topSportName: string | null = null;
    if (!data.sportId && rows && rows.length) {
      const tally: Record<string, { name: string; n: number }> = {};
      for (const r of rows as any[]) {
        const name = r.sports?.name as string | undefined;
        if (!name) continue;
        tally[name] ??= { name, n: 0 };
        tally[name].n++;
      }
      const top = Object.values(tally).sort((a, b) => b.n - a.n)[0];
      topSportName = top?.name ?? null;
    }

    return { sessionsThisMonth, upcomingSessions: upcoming, popularity, topSportName };
  });
