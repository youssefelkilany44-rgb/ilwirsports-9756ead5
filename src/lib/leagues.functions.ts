/**
 * Step 19 — League season registration with Tier Perks wiring.
 *
 * Mirrors `registerForTournament`: free → confirmed instantly; paid → pending
 * (captain submits, organizer approves). Tier perks stack the same way:
 * Elite 25% > Pro 10% off the season entry fee. The discount + source tier
 * are stamped onto `league_teams` so receipts/UI can show "Elite saved RMx".
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const registerForLeagueSeason = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        season_id: z.string().uuid(),
        team_name: z.string().min(2).max(60),
        club_id: z.string().uuid().nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: season, error: sErr } = await supabase
      .from("league_seasons")
      .select("id, league_id, status, entry_fee_cents, max_teams")
      .eq("id", data.season_id)
      .single();
    if (sErr || !season) throw new Error("Season not found");
    if (season.status !== "open") throw new Error("Registration closed");

    // Tier perk: Elite 25% > Pro 10%.
    let discount_pct = 0;
    let discount_source_tier: "pro" | "elite" | null = null;
    let amount = season.entry_fee_cents ?? 0;
    try {
      const { data: tierRaw } = await supabase.rpc("get_active_membership_tier", {
        _user_id: userId,
      });
      const tier = (tierRaw as string | null) ?? "free";
      if (tier === "elite") {
        discount_pct = 25;
        discount_source_tier = "elite";
      } else if (tier === "pro") {
        discount_pct = 10;
        discount_source_tier = "pro";
      }
      if (amount > 0 && discount_pct > 0) {
        amount = Math.max(0, Math.round(amount * (1 - discount_pct / 100)));
      }
    } catch {
      /* fail-open */
    }

    const isFree = amount === 0;
    const status: "confirmed" | "pending_payment" = isFree ? "confirmed" : "pending_payment";

    const { data: team, error: tErr } = await supabase
      .from("league_teams")
      .insert({
        season_id: data.season_id,
        name: data.team_name,
        club_id: data.club_id ?? null,
        captain_user_id: userId,
        discount_pct,
        discount_source_tier,
        status,
        ...(isFree ? { approved_by: userId, approved_at: new Date().toISOString() } : {}),
      })
      .select("id, status")
      .single();
    if (tErr || !team) throw new Error(tErr?.message ?? "Registration failed");

    return { team_id: team.id, status: team.status, amount_cents: amount, discount_pct };
  });
