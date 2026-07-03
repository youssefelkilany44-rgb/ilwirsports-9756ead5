/**
 * Venue live stats — real, deterministic counts only.
 *
 * Sessions are matched by lat/lng proximity (≈110m bounding box) since
 * the `sessions` table stores coordinates rather than a venue_id FK.
 * If we have no signal, we return zeros / nulls and the UI hides the chip —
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
  /** Distinct players currently joined to upcoming sessions at this venue. */
  activePlayersNearby: number;
  /** Most common hour-of-day (0–23) from this month's sessions, or null. */
  peakHour: number | null;
  /** Human label e.g. "Evenings (6–9pm)". Null if no signal. */
  peakHourLabel: string | null;
  /**
   * True only when sessions visibly avoid prayer windows
   * (zuhr 13:00–14:30 OR maghrib 18:30–19:30). Derived from real session
   * timing distribution. Null if not enough data.
   */
  prayerFriendly: boolean | null;
};

function labelHour(h: number): string {
  if (h < 6) return "Early mornings";
  if (h < 11) return `Mornings (${h}–${h + 2}am)`;
  if (h < 14) return "Midday";
  if (h < 17) return `Afternoons (${h - 12}–${h - 10}pm)`;
  if (h < 21) return `Evenings (${h - 12}–${h - 10}pm)`;
  return "Late night";
}

export const getVenueLiveStatsFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => InputSchema.parse(d))
  .handler(async ({ data }): Promise<VenueLiveStats> => {
    const delta = 0.001; // ≈110m at equator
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

    const upcomingRows = (rows ?? []).filter(
      (r: any) => new Date(r.start_at) > now,
    );
    const upcoming = upcomingRows.length;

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

    // Active players nearby — distinct joined participants on upcoming sessions.
    let activePlayersNearby = 0;
    const upcomingIds = upcomingRows.map((r: any) => r.id as string);
    if (upcomingIds.length) {
      const { data: parts } = await supabaseAdmin
        .from("session_participants")
        .select("user_id")
        .in("session_id", upcomingIds)
        .in("status", ["joined", "attended"]);
      activePlayersNearby = new Set((parts ?? []).map((p: any) => p.user_id))
        .size;
    }

    // Peak activity period — modal hour from this month's sessions.
    let peakHour: number | null = null;
    let peakHourLabel: string | null = null;
    let prayerFriendly: boolean | null = null;
    if (rows && rows.length >= 3) {
      const hourly = new Array<number>(24).fill(0);
      for (const r of rows as any[]) {
        const h = new Date(r.start_at).getHours();
        hourly[h]++;
      }
      let bestH = -1;
      let bestN = 0;
      for (let h = 0; h < 24; h++) {
        if (hourly[h] > bestN) {
          bestN = hourly[h];
          bestH = h;
        }
      }
      if (bestH >= 0) {
        peakHour = bestH;
        peakHourLabel = labelHour(bestH);
      }

      // Prayer-friendly: low/zero density during zuhr (13–14) and maghrib (18:30–19:30)
      // relative to surrounding hours.
      const around = (a: number, b: number) =>
        hourly.slice(a, b).reduce((s, n) => s + n, 0);
      const zuhr = around(13, 15);
      const beforeZuhr = around(11, 13);
      const afterZuhr = around(15, 17);
      const maghrib = around(18, 20);
      const beforeMaghrib = around(16, 18);
      const afterMaghrib = around(20, 22);
      const respectsZuhr =
        zuhr === 0 && (beforeZuhr > 0 || afterZuhr > 0);
      const respectsMaghrib =
        maghrib === 0 && (beforeMaghrib > 0 || afterMaghrib > 0);
      prayerFriendly = respectsZuhr || respectsMaghrib;
    }

    return {
      sessionsThisMonth,
      upcomingSessions: upcoming,
      popularity,
      topSportName,
      activePlayersNearby,
      peakHour,
      peakHourLabel,
      prayerFriendly,
    };
  });
