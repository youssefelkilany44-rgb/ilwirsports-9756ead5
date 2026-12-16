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
import { computeVenuePeakStats } from "@/lib/venue-peak-stats";

/** Access values that gate entry even when the session is listed as public. */
const NON_PUBLIC_ACCESS = new Set(["invite_only", "invite-only", "private", "members_only", "request"]);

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

export const getVenueLiveStatsFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => InputSchema.parse(d))
  .handler(async ({ data }): Promise<VenueLiveStats> => {
    const delta = 0.001; // ≈110m at equator
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString();

    let q = supabaseAdmin
      .from("sessions")
      .select("id, sport_id, start_at, access, sports(name)")
      .gte("lat", data.lat - delta)
      .lte("lat", data.lat + delta)
      .gte("lng", data.lng - delta)
      .lte("lng", data.lng + delta)
      .gte("start_at", monthStart)
      .lt("start_at", monthEnd)
      // Public activity only. A private or club session happening at these
      // coordinates is not public information, and counting it here let anyone
      // map where people gather without seeing a single session.
      .eq("visibility", "public")
      .neq("status", "cancelled");

    if (data.sportId) q = q.eq("sport_id", data.sportId);

    const { data: rawRows } = await q.limit(200);
    // visibility='public' is not the whole gate: access='private' / 'invite_only'
    // on a public listing still requires the host to let you in, so those rows
    // must not contribute to a public activity count either.
    const rows = (rawRows ?? []).filter(
      (r: any) => !NON_PUBLIC_ACCESS.has(String(r.access ?? "").toLowerCase()),
    );
    const sessionsThisMonth = rows.length;

    const upcomingRows = (rows ?? []).filter((r: any) => new Date(r.start_at) > now);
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
      activePlayersNearby = new Set((parts ?? []).map((p: any) => p.user_id)).size;
    }

    // Peak activity period — modal KL-local hour from this month's sessions.
    const { peakHour, peakHourLabel, prayerFriendly } = computeVenuePeakStats(
      (rows ?? []).map((r: any) => r.start_at as string),
    );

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

