import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";
import { sportRowMatches } from "@/lib/sport-match";

/**
 * Resolve free-text sport ("futsal") to a sports.id, then filter server-side
 * on clubs.sport_id.
 *
 * - hit → `{ id }`
 * - sport genuinely absent → `{ id: null }` (honest empty, no name guessing)
 * - lookup itself failed (RLS / network) → `{ id: null, unknown: true }`,
 *   and the caller keeps the legacy name-substring best-effort rather than
 *   reporting zero rows for a query that may have matches.
 */
export async function resolveClubSportId(
  sb: SupabaseClient,
  sport: string,
): Promise<{ id: string | null; unknown?: boolean }> {
  try {
    const { data, error } = await (sb as any).from("sports").select("id, slug, name").limit(200);
    if (error) return { id: null, unknown: true };
    const hit = ((data ?? []) as Array<{ id: string; slug?: string | null; name?: string | null }>).find(
      (r) => sportRowMatches(r, sport),
    );
    return { id: hit?.id ?? null };
  } catch {
    return { id: null, unknown: true };
  }
}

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
    // Guest-safe scope: only listed, non-suspended clubs. The connector runs
    // under the caller's JWT (authenticated clubs reads are allowed), but
    // private / suspended rows must never leak through this surface.
    // NOTE: `primary_sport_id` never existed — the column is `sport_id`
    // (20260510100008). Selecting the wrong name was a 42703 on every call,
    // surfaced as `clubs_read_failed`. Verified live 2026-09-08.
    let q = (sb as any)
      .from("clubs")
      .select("id, name, slug, city, sport_id, member_count")
      .eq("is_public", true)
      .eq("suspended", false)
      .limit(limit ?? 15);
    if (city) q = q.ilike("city", `%${city}%`);
    let sportFallback: string | null = null;
    if (sport) {
      const resolved = await resolveClubSportId(sb as any, sport);
      if (resolved.id) {
        q = q.eq("sport_id", resolved.id);
      } else if (!resolved.unknown) {
        return jsonResult({ clubs: [] });
      } else {
        // unknown → fall through to the name-substring best-effort below.
        sportFallback = sport;
      }
    }
    const { data, error } = await q;
    if (error) return errorResult("Could not load clubs.", "clubs_read_failed");
    let rows = data ?? [];
    if (sportFallback) {
      // best-effort: filter clubs whose name mentions the sport when the
      // sports lookup itself was unreachable (never when it resolved empty).
      const s = sportFallback.toLowerCase();
      rows = rows.filter((r: any) => (r.name ?? "").toLowerCase().includes(s));
    }
    return jsonResult({ clubs: rows });
  },
});
