/**
 * WORKER B (Wave 2 · W3 competition) — Tournament bracket preview server fn.
 *
 * Read-only: organizers (and members) preview the deterministic draw before
 * `generateBracket` writes it. No inserts, no updates, no deletes — enforced
 * by test. Seeding ceremony is registration order, so the preview and the
 * generated bracket agree on WHO is seeded WHERE; the generated bracket pairs
 * adjacent seeds while the preview pairs top-vs-bottom (standard seeding) and
 * says so, so nobody mistakes one for the other.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { previewDraw } from "@/lib/tournament-bracket-runtime";

export const previewTournamentBracket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        tournament_id: z.string().uuid(),
        third_place: z.boolean().default(false),
        home_and_away: z.boolean().default(false),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as { supabase: any };
    const { data: t } = await supabase
      .from("tournaments")
      .select("id, format, status, max_teams")
      .eq("id", data.tournament_id)
      .maybeSingle();
    if (!t) throw new Error("Tournament not found");
    if (t.format !== "single_elim" && t.format !== "round_robin") {
      throw new Error(`unknown_format: ${t.format}`);
    }
    const { data: teams } = await supabase
      .from("tournament_teams")
      .select("id, name, seed")
      .eq("tournament_id", data.tournament_id)
      .order("seed", { ascending: true })
      .order("id", { ascending: true });
    if (!teams || teams.length < 2) throw new Error("Need at least 2 teams");
    return {
      ...previewDraw(t.id, t.format, (teams as any[]).map((tm) => ({
        id: tm.id as string,
        name: (tm.name ?? "Team") as string,
        seed: Number(tm.seed ?? 0),
      })), {
        thirdPlace: data.third_place,
        homeAndAway: data.home_and_away,
      }),
      teamCount: (teams as any[]).length,
      maxTeams: (t as any).max_teams as number,
      status: (t as any).status as string,
    };
  });
