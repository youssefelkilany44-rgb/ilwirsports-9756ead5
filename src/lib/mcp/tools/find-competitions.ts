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
    // Filters run in the database, before the limit. Neither table has
    // sport_id (leagues.sport is text; tournaments have no sport at all).
    const like = (v: string) => `%${v.replace(/[%_]/g, "")}%`;
    let leaguesQ: any = wantLeagues ? sb.from("leagues").select("id, name, slug, sport, city, status") : null;
    if (leaguesQ && city) leaguesQ = leaguesQ.ilike("city", like(city));
    if (leaguesQ && sport) leaguesQ = leaguesQ.ilike("sport", like(sport));
    let tournamentsQ: any = wantTournaments ? sb.from("tournaments").select("id, name, city, status, starts_at") : null;
    if (tournamentsQ && city) tournamentsQ = tournamentsQ.ilike("city", like(city));
    const [leaguesRes, tournamentsRes] = await Promise.all([
      leaguesQ ? leaguesQ.limit(lim) : Promise.resolve({ data: [] as any[] }),
      tournamentsQ ? tournamentsQ.limit(lim) : Promise.resolve({ data: [] as any[] }),
    ]);
    // A failed read must surface as an error, never as "no competitions"
    // (live 2026-10-12: a nonexistent sport_id hid all 5 leagues).
    if ((leaguesRes as any).error || (tournamentsRes as any).error)
      return errorResult("Could not load competitions right now. Please try again.", "read_failed");
    return jsonResult({
      leagues: (leaguesRes as any).data ?? [],
      tournaments: (tournamentsRes as any).data ?? [],
      ...(sport && wantTournaments
        ? { notes: "Tournaments are not tagged by sport yet, so the sport filter applies to leagues only." }
        : {}),
    });
  },
});
