import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "find_clubs",
  title: "Ask ILWIR: find clubs",
  description: "Find real ILWIR clubs the player can explore or join, filtered by sport or city.",
  inputSchema: {
    sport: z.string().max(60).optional(),
    city: z.string().max(80).optional(),
    limit: z.number().int().min(1).max(30).optional(),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ sport, city, limit }, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Please sign in first.", "unauthenticated");
    const sb = supabaseForUser(ctx);
    let q = sb
      .from("clubs")
      .select("id, name, slug, city, primary_sport_id, member_count")
      .limit(limit ?? 15);
    if (city) q = q.ilike("city", `%${city}%`);
    const { data, error } = await q;
    if (error) return errorResult("Could not load clubs.", "clubs_read_failed");
    let rows = data ?? [];
    if (sport) {
      // best-effort: filter clubs whose name mentions the sport when we can't join sports here
      const s = sport.toLowerCase();
      rows = rows.filter((r: any) => (r.name ?? "").toLowerCase().includes(s));
    }
    return jsonResult({ clubs: rows });
  },
});
