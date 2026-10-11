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
            .select("id, name, slug, sport, city, status")
            .limit(lim)
        : Promise.resolve({ data: [] as any[] }),
      wantTournaments
        ? sb
            .from("tournaments")
            .select("id, name, city, status, starts_at")
            .limit(lim)
        : Promise.resolve({ data: [] as any[] }),
    ]);
    // Neither table has sport_id (leagues.sport is text); a failed read must
    // surface as an error, never as "no competitions" (live 2026-10-12).
    if ((leaguesRes as any).error || (tournamentsRes as any).error)
      return errorResult("Could not load competitions right now. Please try again.", "read_failed");
    const filter = (rows: any[]) =>
      rows.filter((r) => {
        if (city && !(r.city ?? "").toLowerCase().includes(city.toLowerCase())) return false;
        if (
          sport &&
          !String(r.sport ?? "").toLowerCase().includes(sport.toLowerCase())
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
