import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "find_competitions",
  title: "Ask ILWIR: find competitions",
  description:
    "Find real leagues and tournaments the player can explore or join, filtered by sport, city, or type.",
  inputSchema: {
    sport: z.string().max(60).optional(),
    city: z.string().max(80).optional(),
    type: z.enum(["league", "tournament", "any"]).optional(),
    limit: z.number().int().min(1).max(30).optional(),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ sport, city, type, limit }, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Please sign in first.", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const lim = limit ?? 10;
    const wantLeagues = !type || type === "league" || type === "any";
    const wantTournaments = !type || type === "tournament" || type === "any";
    const [leaguesRes, tournamentsRes] = await Promise.all([
      wantLeagues
        ? sb
            .from("leagues")
            .select("id, name, city, status, sport_id, sports(name,slug)")
            .limit(lim)
        : Promise.resolve({ data: [] as any[] }),
      wantTournaments
        ? sb
            .from("tournaments")
            .select("id, name, city, status, sport_id, starts_at, sports(name,slug)")
            .limit(lim)
        : Promise.resolve({ data: [] as any[] }),
    ]);
    const filter = (rows: any[]) =>
      rows.filter((r) => {
        if (city && !(r.city ?? "").toLowerCase().includes(city.toLowerCase())) return false;
        if (
          sport &&
          !(
            r.sports?.slug === sport.toLowerCase() ||
            r.sports?.name?.toLowerCase().includes(sport.toLowerCase())
          )
        )
          return false;
        return true;
      });
    return jsonResult({
      leagues: filter((leaguesRes as any).data ?? []),
      tournaments: filter((tournamentsRes as any).data ?? []),
    });
  },
});
