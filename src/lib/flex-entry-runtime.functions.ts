/**
 * WORKER B (Wave 2 · W3 competition) — Flex entry RUNTIME server fns.
 *
 * - `getFlexEntryState`: discover → eligibility → capacity → authoritative fee
 *   → join state → dashboard → opponent → result → ranking, derived from REAL
 *   tables through the pure composer. Read-only.
 * - `proposeFlexMatchTime`: counter-proposal / reschedule on the EXISTING
 *   `scheduled_at` + `status` columns. Accepted → proposed on counter (the
 *   opponent must accept the new time); proposed → proposed on edit. No
 *   migration, no new states.
 * - `resolveFlexMatchException`: organizer/admin-only mapping of the journey's
 *   no-show / walkover / deadline / expiry / cancel / duplicate states onto
 *   EXISTING `flex_matches.status` + `flex_match_results` columns:
 *     no-show / walkover → confirmed result for the present side with EMPTY
 *       sets (a walkover win with zero sets played — never fabricated game
 *       scores; the Kotam trigger awards win/loss points from winner_side).
 *     expire / cancel / void → 'void', refused once confirmed (standings +
 *       Glicko already applied; voiding after would corrupt the table).
 *     duplicate → absorbed with no write (idempotency, mirrors
 *       competition-entry duplicate_ignored).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  authoritativeFlexFee,
  deriveFlexEntryState,
  type FlexMatchSnapshot,
  type FlexMatchStatus,
} from "@/lib/flex-entry-runtime";

async function notifySafe(args: {
  userIds: string[];
  title: string;
  body: string;
  url: string;
  event: string;
  dedupeKey?: string;
}): Promise<void> {
  try {
    const { notifyUsers } = await import("@/lib/notify.server");
    await notifyUsers({
      userIds: args.userIds,
      category: "sessions",
      title: args.title,
      body: args.body,
      url: args.url,
      event: args.event,
      dedupeKey: args.dedupeKey ?? null,
      source: "flex-entry-runtime",
    });
  } catch {
    /* best-effort */
  }
}

async function leagueIdForSeason(supabase: any, seasonId: string): Promise<string | null> {
  const { data } = await supabase
    .from("league_seasons")
    .select("league_id")
    .eq("id", seasonId)
    .maybeSingle();
  return ((data as any)?.league_id as string | undefined) ?? null;
}

// ─── GET entry state ──────────────────────────────────────────────────────────
export const getFlexEntryState = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ season_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { data: season } = await supabase
      .from("league_seasons")
      .select("id,status,entry_fee_cents,currency,max_teams")
      .eq("id", data.season_id)
      .maybeSingle();
    if (!season) {
      return deriveFlexEntryState({
        season: null,
        playerCount: 0,
        myPlayer: null,
        hasPendingOrder: false,
        myMatches: [],
      });
    }
    const [{ count: playerCount }, { data: myPlayer }, { data: pendingOrders }] =
      await Promise.all([
        supabase
          .from("flex_players")
          .select("id", { count: "exact", head: true })
          .eq("season_id", data.season_id),
        supabase
          .from("flex_players")
          .select("id,division_id,status")
          .eq("season_id", data.season_id)
          .eq("user_id", userId)
          .maybeSingle(),
        supabase
          .from("orders")
          .select("id")
          .eq("user_id", userId)
          .eq("status", "pending")
          .like("notes", `flex_entry:${data.season_id}:%`)
          .limit(1),
      ]);
    let myMatches: FlexMatchSnapshot[] = [];
    if (myPlayer?.id) {
      const { data: matches } = await supabase
        .from("flex_matches")
        .select("id,status,side_a_player_id")
        .eq("season_id", data.season_id)
        .or(`side_a_player_id.eq.${myPlayer.id},side_b_player_id.eq.${myPlayer.id}`)
        .order("created_at", { ascending: false })
        .limit(20);
      myMatches = ((matches ?? []) as any[]).map((m) => ({
        id: m.id as string,
        status: m.status as FlexMatchStatus,
        mine: m.side_a_player_id === myPlayer.id,
      }));
    }
    const fee = authoritativeFlexFee({
      id: season.id,
      status: season.status,
      entry_fee_cents: Number(season.entry_fee_cents ?? 0),
      currency: season.currency ?? null,
      max_teams: Number(season.max_teams ?? 0),
    });
    return {
      ...deriveFlexEntryState({
        season: {
          id: season.id,
          status: season.status,
          entry_fee_cents: Number(season.entry_fee_cents ?? 0),
          currency: season.currency ?? null,
          max_teams: Number(season.max_teams ?? 0),
        },
        playerCount: playerCount ?? 0,
        myPlayer: myPlayer
          ? {
              id: myPlayer.id as string,
              division_id: (myPlayer.division_id ?? null) as string | null,
              status: myPlayer.status as string,
            }
          : null,
        hasPendingOrder: ((pendingOrders ?? []) as any[]).length > 0,
        myMatches,
      }),
      fee,
      leagueId: await leagueIdForSeason(supabase, data.season_id),
    };
  });

// ─── POST counter-propose / reschedule ────────────────────────────────────────
export const proposeFlexMatchTime = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ match_id: z.string().uuid(), scheduled_at: z.string().datetime() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { data: m } = await supabase
      .from("flex_matches")
      .select(
        "id,status,season_id,side_a_player_id,side_b_player_id," +
          "side_a:flex_players!flex_matches_side_a_player_id_fkey(user_id)," +
          "side_b:flex_players!flex_matches_side_b_player_id_fkey(user_id)",
      )
      .eq("id", data.match_id)
      .maybeSingle();
    if (!m) throw new Error("match_not_found");
    const users = [(m.side_a as any)?.user_id, (m.side_b as any)?.user_id].filter(Boolean);
    if (!users.includes(userId)) throw new Error("not_participant");
    if (m.status !== "proposed" && m.status !== "accepted") {
      throw new Error(`match_locked: cannot reschedule a ${m.status} match`);
    }
    // A counter on an accepted match re-opens agreement: the new time needs
    // an accept. A proposed match stays proposed with the new time.
    const next = "proposed";
    const { error } = await supabase
      .from("flex_matches")
      .update({ scheduled_at: data.scheduled_at, status: next })
      .eq("id", data.match_id);
    if (error) throw new Error(error.message);
    const other = users.find((u: string) => u !== userId);
    const leagueId = await leagueIdForSeason(supabase, m.season_id);
    if (other) {
      await notifySafe({
        userIds: [other],
        title: "New match time proposed",
        body: "Your opponent suggested a different time. Open the match to accept.",
        url: leagueId ? `/flexmatch/${leagueId}/${data.match_id}` : "/leagues",
        event: "flex_match_time_proposed",
        dedupeKey: `flex_match_time_proposed:${data.match_id}:${data.scheduled_at}`,
      });
    }
    return { ok: true as const, status: next };
  });

// ─── POST organizer/admin exception resolution ────────────────────────────────
const EXCEPTION = z.enum(["no_show", "walkover", "expire", "cancel", "void", "duplicate"]);

export const resolveFlexMatchException = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        match_id: z.string().uuid(),
        action: EXCEPTION,
        winner_side: z.enum(["a", "b"]).optional(),
        note: z.string().trim().min(2).max(1000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { data: m } = await supabase
      .from("flex_matches")
      .select(
        "id,status,season_id,side_a_player_id,side_b_player_id," +
          "side_a:flex_players!flex_matches_side_a_player_id_fkey(user_id)," +
          "side_b:flex_players!flex_matches_side_b_player_id_fkey(user_id)",
      )
      .eq("id", data.match_id)
      .maybeSingle();
    if (!m) throw new Error("match_not_found");

    // Duplicate submission is absorbed, never double-counted.
    if (data.action === "duplicate") {
      return { ok: true as const, absorbed: true as const };
    }
    if (m.status === "confirmed") {
      throw new Error("match_confirmed: standings already applied — voiding would corrupt the table");
    }

    // Organizer of the season, or platform admin. Participants cannot award
    // themselves a walkover.
    const { data: org } = await supabase
      .from("league_seasons")
      .select("leagues!inner(organizer_id)")
      .eq("id", m.season_id)
      .maybeSingle();
    const orgId = (org as any)?.leagues?.organizer_id as string | undefined;
    const { data: adminCheck } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (orgId !== userId && !adminCheck) throw new Error("not_organizer");

    const leagueId = await leagueIdForSeason(supabase, m.season_id);
    const participants = [(m.side_a as any)?.user_id, (m.side_b as any)?.user_id].filter(
      Boolean,
    ) as string[];

    if (data.action === "no_show" || data.action === "walkover") {
      if (!data.winner_side) throw new Error("winner_side_required");
      const now = new Date().toISOString();
      // Walkover result: EMPTY sets — a win with zero sets played. Game scores
      // are never fabricated; the Kotam trigger awards win/loss points from
      // winner_side alone.
      const { error: rErr } = await supabase.from("flex_match_results").insert({
        match_id: data.match_id,
        winner_side: data.winner_side,
        sets: [],
        match_format: "walkover",
        reported_by: userId,
        status: "confirmed",
        confirmed_by: userId,
        confirmed_at: now,
        dispute_note: data.note ?? `${data.action} awarded by organizer`,
      });
      if (rErr) throw new Error(rErr.message);
      const { error: mErr } = await supabase
        .from("flex_matches")
        .update({ status: "confirmed" })
        .eq("id", data.match_id);
      if (mErr) throw new Error(mErr.message);
      await notifySafe({
        userIds: participants,
        title: data.action === "no_show" ? "No-show recorded" : "Walkover awarded",
        body: "The organizer finalized this match. Standings are updated.",
        url: leagueId ? `/leagues/${leagueId}` : "/leagues",
        event: "flex_match_exception_resolved",
        dedupeKey: `flex_exception:${data.match_id}:${data.action}`,
      });
      return { ok: true as const, status: "confirmed" as const };
    }

    // expire / cancel / void → void. Terminal, pre-confirm only (guarded above).
    const { error } = await supabase
      .from("flex_matches")
      .update({ status: "void" })
      .eq("id", data.match_id);
    if (error) throw new Error(error.message);
    return { ok: true as const, status: "void" as const };
  });
