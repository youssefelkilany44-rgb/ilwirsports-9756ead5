/**
 * Advanced standings analytics — gated by `leagues.advancedStandings` (Pro+).
 *
 * Fail-CLOSED: server re-checks the caller's tier via `requireTier`. UI must
 * still wrap the panel in <PerkGate perk="leagues.advancedStandings"> so free
 * users see the upsell, but the server is the source of truth.
 *
 * Pure derivation from existing tables (league_fixtures + league_teams).
 * No new schema.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireTier } from "@/lib/membership.functions";

export type AdvancedTeamRow = {
  team_id: string;
  team_name: string;
  played: number;
  points: number;
  ppg: number;
  goal_diff: number;
  clean_sheets: number;
  form: ("W" | "D" | "L")[]; // most recent last, up to 5
  longest_win_streak: number;
  home: { p: number; w: number; d: number; l: number; gf: number; ga: number };
  away: { p: number; w: number; d: number; l: number; gf: number; ga: number };
};

export const getAdvancedStandings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { seasonId: string }) => z.object({ seasonId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    // Fail-CLOSED: server re-checks tier
    await requireTier(context, "leagues.advancedStandings");
    const { supabase } = context as any;

    const [{ data: fixtures }, { data: teams }] = await Promise.all([
      supabase
        .from("league_fixtures")
        .select("home_team_id, away_team_id, home_score, away_score, status, scheduled_at")
        .eq("season_id", data.seasonId)
        .eq("status", "played")
        .order("scheduled_at", { ascending: true }),
      (supabase as any).rpc("list_public_league_teams", { _season_id: data.seasonId }),
    ]);

    const byId = new Map<string, AdvancedTeamRow>();
    (teams ?? []).forEach((t: any) => {
      byId.set(t.id, {
        team_id: t.id,
        team_name: t.name,
        played: 0,
        points: 0,
        ppg: 0,
        goal_diff: 0,
        clean_sheets: 0,
        form: [],
        longest_win_streak: 0,
        home: { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 },
        away: { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 },
      });
    });

    // Track ordered results per team for form + streak.
    const results: Record<string, ("W" | "D" | "L")[]> = {};

    for (const f of (fixtures ?? []) as any[]) {
      const home = byId.get(f.home_team_id);
      const away = byId.get(f.away_team_id);
      if (!home || !away) continue;
      const hs = f.home_score ?? 0,
        as = f.away_score ?? 0;

      home.played++;
      away.played++;
      home.home.p++;
      away.away.p++;
      home.home.gf += hs;
      home.home.ga += as;
      away.away.gf += as;
      away.away.ga += hs;
      if (as === 0) home.clean_sheets++;
      if (hs === 0) away.clean_sheets++;

      let hR: "W" | "D" | "L", aR: "W" | "D" | "L";
      if (hs > as) {
        home.points += 3;
        hR = "W";
        aR = "L";
        home.home.w++;
        away.away.l++;
      } else if (hs < as) {
        away.points += 3;
        aR = "W";
        hR = "L";
        away.away.w++;
        home.home.l++;
      } else {
        home.points++;
        away.points++;
        hR = "D";
        aR = "D";
        home.home.d++;
        away.away.d++;
      }

      (results[home.team_id] ??= []).push(hR);
      (results[away.team_id] ??= []).push(aR);
    }

    // Finalize derived stats
    for (const row of byId.values()) {
      row.goal_diff = row.home.gf + row.away.gf - (row.home.ga + row.away.ga);
      row.ppg = row.played ? +(row.points / row.played).toFixed(2) : 0;
      const r = results[row.team_id] ?? [];
      row.form = r.slice(-5);
      let cur = 0,
        best = 0;
      for (const x of r) {
        if (x === "W") {
          cur++;
          best = Math.max(best, cur);
        } else cur = 0;
      }
      row.longest_win_streak = best;
    }

    const rows = [...byId.values()].sort(
      (a, b) => b.points - a.points || b.goal_diff - a.goal_diff,
    );
    return { rows, total_fixtures_played: (fixtures ?? []).length };
  });
