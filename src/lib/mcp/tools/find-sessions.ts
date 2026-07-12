import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";

function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export default defineTool({
  name: "find_sessions",
  title: "Ask ILWIR: find sessions",
  description:
    "Find upcoming public ILWIR sessions filtered by sport, city, date, or nearby coordinates. Returns real sessions only — never fabricated.",
  inputSchema: {
    sport: z.string().max(60).optional().describe("Sport slug or name, e.g. 'futsal'."),
    city: z.string().max(80).optional(),
    date: z.string().max(20).optional().describe("YYYY-MM-DD; returns sessions on that day."),
    free_only: z.boolean().optional(),
    max_distance_km: z.number().positive().max(200).optional(),
    near_lat: z.number().optional(),
    near_lng: z.number().optional(),
    limit: z.number().int().min(1).max(30).optional(),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    if (!ctx.isAuthenticated())
      return errorResult("Please sign in to ILWIR first.", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const nowIso = new Date().toISOString();
    let q = sb
      .from("sessions")
      .select(
        "id, title, sport_id, start_at, end_at, venue_name, city, fee_cents, currency, capacity, host_id, visibility, status, lat, lng, sports(name,slug)",
      )
      .gte("start_at", nowIso)
      .eq("visibility", "public")
      .neq("status", "cancelled")
      .order("start_at", { ascending: true })
      .limit(input.limit ?? 15);
    if (input.city) q = q.ilike("city", `%${input.city}%`);
    if (input.free_only) q = q.eq("fee_cents", 0);
    if (input.date) {
      const start = new Date(`${input.date}T00:00:00Z`).toISOString();
      const end = new Date(`${input.date}T23:59:59Z`).toISOString();
      q = q.gte("start_at", start).lte("start_at", end);
    }
    const { data, error } = await q;
    if (error) return errorResult("Could not search sessions right now.", "sessions_search_failed");
    let rows = (data ?? []) as any[];
    if (input.sport) {
      const s = input.sport.toLowerCase();
      rows = rows.filter(
        (r) => r.sports?.slug?.toLowerCase() === s || r.sports?.name?.toLowerCase().includes(s),
      );
    }
    if (input.near_lat != null && input.near_lng != null) {
      rows = rows
        .map((r) => ({
          ...r,
          distance_km:
            r.lat && r.lng
              ? Number(distanceKm(input.near_lat!, input.near_lng!, r.lat, r.lng).toFixed(1))
              : null,
        }))
        .filter(
          (r) =>
            input.max_distance_km == null ||
            r.distance_km == null ||
            r.distance_km <= input.max_distance_km,
        )
        .sort((a, b) => (a.distance_km ?? 9999) - (b.distance_km ?? 9999));
    }
    return jsonResult({ sessions: rows, count: rows.length });
  },
});
