import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertCanOrganize } from "@/lib/organizer-capability";
import { knockoutWinner } from "@/lib/tournament-bracket";

export const createTournament = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        name: z.string().min(2).max(80),
        description: z.string().max(1000).optional(),
        club_id: z.string().uuid().nullable().optional(),
        format: z.enum(["single_elim", "round_robin"]).default("single_elim"),
        max_teams: z.number().int().min(2).max(64).default(8),
        starts_at: z.string().optional(),
        ends_at: z.string().optional(),
        registration_closes_at: z.string().optional(),
        fee_cents: z.number().int().min(0).default(0),
        banner_url: z.string().url().optional().nullable(),
        origin_type: z.enum(["direct", "league_playoff"]).default("direct"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    // Ungated before this: /tournaments/new inserts status "open", so any
    // signed-in account could publish a tournament straight onto the public
    // index with no review, no commission rate and no audit row. The "Create"
    // button on /tournaments was rendered for everyone.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await assertCanOrganize(supabase, supabaseAdmin, userId);
    const { data: t, error } = await supabase
      .from("tournaments")
      .insert({
        name: data.name,
        description: data.description ?? null,
        club_id: data.club_id ?? null,
        format: data.format,
        max_teams: data.max_teams,
        starts_at: data.starts_at ?? null,
        ends_at: data.ends_at ?? null,
        registration_closes_at: data.registration_closes_at ?? null,
        fee_cents: data.fee_cents,
        banner_url: data.banner_url ?? null,
        created_by: userId,
        status: "open",
        origin_type: data.origin_type,
      } as any)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    if (data.club_id && t?.id) {
      await notifyClubCompetitionPublished(supabase, {
        clubId: data.club_id,
        organizerId: userId,
        compName: data.name,
        compKind: "tournament",
        link: `/tournaments/${t.id}`,
      });
    }
    return t;
  });

async function notifyClubCompetitionPublished(
  supabase: any,
  args: {
    clubId: string;
    organizerId: string;
    compName: string;
    compKind: "league" | "tournament";
    link: string;
  },
) {
  try {
    const [{ data: club }, { data: organizer }, { data: members }] = await Promise.all([
      supabase.from("clubs").select("name").eq("id", args.clubId).maybeSingle(),
      supabase.from("profiles").select("display_name").eq("id", args.organizerId).maybeSingle(),
      supabase.from("club_members").select("user_id").eq("club_id", args.clubId),
    ]);
    const clubName = club?.name ?? "your club";
    const who = organizer?.display_name ?? "An organizer";
    const rows = (members ?? [])
      .map((m: { user_id: string }) => m.user_id)
      .filter((uid: string) => uid && uid !== args.organizerId)
      .map((uid: string) => ({
        user_id: uid,
        type: "club_competition_published",
        title: `New ${args.compKind} in ${clubName}`,
        body: `${who} launched ${args.compName} in ${clubName}`,
        link: args.link,
      }));
    if (rows.length) await supabase.from("notifications").insert(rows);
  } catch {
    /* notifications are best-effort; never block create */
  }
}

export { notifyClubCompetitionPublished };

export const USE_PAID_TOURNAMENT_RAIL_MESSAGE =
  "This tournament has an entry fee — register through the paid entry so your payment confirms the place.";

export const registerTeam = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        tournament_id: z.string().uuid(),
        name: z.string().min(2).max(60),
        club_id: z.string().uuid().nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { count } = await supabase
      .from("tournament_teams")
      .select("id", { count: "exact", head: true })
      .eq("tournament_id", data.tournament_id);
    const { data: t } = await supabase
      .from("tournaments")
      .select("max_teams, status, fee_cents")
      .eq("id", data.tournament_id)
      .single();
    if (!t) throw new Error("Tournament not found");
    if (t.status !== "open") throw new Error("Registration closed");
    // Fail closed on money: this legacy free insert creates NO registration
    // row and starts NO checkout, so on a paid tournament it would be entry
    // without payment. Paid entry lives in registerForTournament
    // (team + tournament_registrations + HitPay checkout + webhook confirm).
    if (Number((t as any).fee_cents ?? 0) > 0) {
      throw new Error(USE_PAID_TOURNAMENT_RAIL_MESSAGE);
    }
    if ((count ?? 0) >= t.max_teams) throw new Error("Tournament full");

    const { data: team, error } = await supabase
      .from("tournament_teams")
      .insert({
        tournament_id: data.tournament_id,
        name: data.name,
        club_id: data.club_id ?? null,
        captain_id: userId,
        seed: (count ?? 0) + 1,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return team;
  });

export const withdrawTeam = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ team_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;

    // 1. Fetch team
    const { data: team, error: teamErr } = await supabase
      .from("tournament_teams")
      .select("id, tournament_id, name, club_id")
      .eq("id", data.team_id)
      .single();
    if (teamErr || !team) throw new Error("Team not found");

    // 2. Check if bracket matches exist
    const { data: matches, error: matchErr } = await supabase
      .from("tournament_matches")
      .select("id, round, bracket_slot, home_team_id, away_team_id, home_club, away_club, completed_at, next_match_id")
      .eq("tournament_id", team.tournament_id);
    if (matchErr) throw new Error(matchErr.message);

    const hasBracket = (matches ?? []).length > 0;

    if (!hasBracket) {
      // Pre-bracket: safe raw delete
      const { data: delData, error: delErr } = await supabase
        .from("tournament_teams")
        .delete()
        .eq("id", data.team_id)
        .select("id");
      if (delErr) throw new Error(delErr.message);
      if (!delData || delData.length === 0) {
        throw new Error("Unauthorized or team not found");
      }
      return { ok: true, withdrawn: false, deleted: true };
    }

    // Bracket exists: refuse raw delete, transition team to withdrawn
    const updatedName = team.name.includes("(Withdrawn)") ? team.name : `${team.name} (Withdrawn)`;
    const { data: updatedTeam, error: updateTeamErr } = await supabase
      .from("tournament_teams")
      .update({ name: updatedName })
      .eq("id", data.team_id)
      .select("id");
    if (updateTeamErr) throw new Error(updateTeamErr.message);
    if (!updatedTeam || updatedTeam.length === 0) {
      throw new Error("Unauthorized or team update failed");
    }

    // Advance opponent by bye for all uncompleted matches involving this team
    const pendingMatches = (matches ?? []).filter(
      (m) =>
        !m.completed_at &&
        (m.home_team_id === data.team_id || m.away_team_id === data.team_id),
    );

    for (const m of pendingMatches) {
      const isHome = m.home_team_id === data.team_id;
      const opponentTeamId = isHome ? m.away_team_id : m.home_team_id;
      const opponentClubId = isHome ? m.away_club : m.home_club;
      const homeScore = isHome ? 0 : 1;
      const awayScore = isHome ? 1 : 0;
      const now = new Date().toISOString();

      const { data: matchUpdated, error: matchUpErr } = await supabase
        .from("tournament_matches")
        .update({
          home_score: homeScore,
          away_score: awayScore,
          completed_at: now,
        })
        .eq("id", m.id)
        .select("id");
      if (matchUpErr) throw new Error(matchUpErr.message);
      if (!matchUpdated || matchUpdated.length === 0) {
        throw new Error("Failed to update tournament match: unauthorized or match not found");
      }

      // If next match exists and opponent is known, advance opponent to next round
      if (m.next_match_id && opponentTeamId) {
        const { data: nextMatch, error: nextMatchErr } = await supabase
          .from("tournament_matches")
          .select("id, home_team_id, away_team_id")
          .eq("id", m.next_match_id)
          .single();
        if (nextMatchErr) throw new Error(nextMatchErr.message);

        if (nextMatch) {
          if (!nextMatch.home_team_id) {
            const { data: upNext, error: nextUpErr } = await supabase
              .from("tournament_matches")
              .update({
                home_team_id: opponentTeamId,
                home_club: opponentClubId,
              })
              .eq("id", m.next_match_id)
              .select("id");
            if (nextUpErr) throw new Error(nextUpErr.message);
            if (!upNext || upNext.length === 0) {
              throw new Error("Failed to advance opponent to next match: unauthorized or match not found");
            }
          } else if (!nextMatch.away_team_id && nextMatch.home_team_id !== opponentTeamId) {
            const { data: upNext, error: nextUpErr } = await supabase
              .from("tournament_matches")
              .update({
                away_team_id: opponentTeamId,
                away_club: opponentClubId,
              })
              .eq("id", m.next_match_id)
              .select("id");
            if (nextUpErr) throw new Error(nextUpErr.message);
            if (!upNext || upNext.length === 0) {
              throw new Error("Failed to advance opponent to next match: unauthorized or match not found");
            }
          }
        }
      }
    }

    return { ok: true, withdrawn: true, deleted: false };

  });

function nextPow2(n: number) {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

export const generateBracket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        tournament_id: z.string().uuid(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: t } = await supabase
      .from("tournaments")
      .select("id, format, status, created_by, club_id")
      .eq("id", data.tournament_id)
      .single();
    if (!t) throw new Error("Tournament not found");
    if (t.created_by !== userId) {
      if (t.club_id) {
        const { data: cm } = await supabase
          .from("club_members")
          .select("role")
          .eq("club_id", t.club_id)
          .eq("user_id", userId)
          .maybeSingle();
        if (!cm || !["owner", "admin"].includes(cm.role as string))
          throw new Error("Not authorized");
      } else {
        throw new Error("Not authorized");
      }
    }

    const { data: teams } = await supabase
      .from("tournament_teams")
      .select("id, club_id, seed")
      .eq("tournament_id", data.tournament_id)
      .order("seed", { ascending: true });
    if (!teams || teams.length < 2) throw new Error("Need at least 2 teams");

    // T003-012 / FR-003-011: Refuse if bracket matches already exist.
    // Destructive restart escape hatch is prohibited.
    const { count: existingCount } = await supabase
      .from("tournament_matches")
      .select("id", { count: "exact", head: true })
      .eq("tournament_id", data.tournament_id);
    if ((existingCount ?? 0) > 0) {
      throw new Error(
        "Bracket already exists for this tournament. Regenerating an existing bracket is not permitted.",
      );
    }

    if (t.format === "single_elim") {
      const size = nextPow2(teams.length);
      const slots: ((typeof teams)[number] | null)[] = [];
      for (let i = 0; i < size; i++) slots.push(teams[i] ?? null);

      const rounds: { id: string; round: number; slot: number }[][] = [];
      let prev: { id: string; round: number; slot: number }[] = [];
      let round = 1;
      let count = size / 2;
      while (count >= 1) {
        const created: { id: string; round: number; slot: number }[] = [];
        for (let i = 0; i < count; i++) {
          const home = round === 1 ? slots[i * 2] : null;
          const away = round === 1 ? slots[i * 2 + 1] : null;
          // No phantom rows: an all-null first-round pairing (5- and 6-team
          // draws pad two trailing nulls into one pair) is unplayable AND
          // uncompletable — knockoutWinner refuses empty slots — so it would
          // sit pending forever and the tournament could never reach
          // completed/champion. Nulls pad at the end, so skipped pairs only
          // ever trail: earlier indices and next_match_id wiring are
          // unaffected, and later (all-null skeleton) rounds still insert.
          // Single-sided pairs stay: the present side advances through the
          // existing bye path in updateMatchScore.
          if (round === 1 && !home && !away) continue;
          const { data: m, error } = await supabase
            .from("tournament_matches")
            .insert({
              tournament_id: data.tournament_id,
              round,
              bracket_slot: i,
              home_team_id: home?.id ?? null,
              away_team_id: away?.id ?? null,
              home_club: home?.club_id ?? null,
              away_club: away?.club_id ?? null,
            })
            .select("id")
            .single();
          if (error) throw new Error(error.message);
          created.push({ id: m.id, round, slot: i });
        }
        if (prev.length) {
          for (let i = 0; i < prev.length; i++) {
            const target = created[Math.floor(i / 2)];
            await supabase
              .from("tournament_matches")
              .update({ next_match_id: target.id })
              .eq("id", prev[i].id);
          }
        }
        prev = created;
        round += 1;
        count = Math.floor(count / 2);
      }
    } else {
      const arr = teams.slice();
      if (arr.length % 2 === 1) arr.push(null as any);
      const n = arr.length;
      const totalRounds = n - 1;
      for (let r = 0; r < totalRounds; r++) {
        for (let i = 0; i < n / 2; i++) {
          const home = arr[i];
          const away = arr[n - 1 - i];
          if (!home || !away) continue;
          await supabase.from("tournament_matches").insert({
            tournament_id: data.tournament_id,
            round: r + 1,
            bracket_slot: i,
            home_team_id: home.id,
            away_team_id: away.id,
            home_club: home.club_id ?? null,
            away_club: away.club_id ?? null,
          });
        }
        const fixed = arr[0];
        const rest = arr.slice(1);
        rest.unshift(rest.pop()!);
        arr.splice(0, arr.length, fixed, ...rest);
      }
    }

    await supabase.from("tournaments").update({ status: "live" }).eq("id", data.tournament_id);
    return { ok: true };
  });

export const updateMatchScore = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        match_id: z.string().uuid(),
        home_score: z.number().int().min(0),
        away_score: z.number().int().min(0),
        completed: z.boolean().default(false),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;

    const { data: currentMatch, error: matchErr } = await supabase
      .from("tournament_matches")
      .select(
        "id, tournament_id, round, bracket_slot, home_team_id, away_team_id, home_club, away_club, next_match_id, tournaments!inner(format)",
      )
      .eq("id", data.match_id)
      .maybeSingle();
    if (matchErr || !currentMatch) throw new Error("Match not found");

    const tFormat = (currentMatch as any).tournaments?.format;
    if (data.completed && tFormat === "single_elim" && data.home_score === data.away_score) {
      throw new Error("Knockout matches cannot end in a tie");
    }

    const update: {
      home_score: number;
      away_score: number;
      completed_at?: string;
    } = {
      home_score: data.home_score,
      away_score: data.away_score,
    };
    if (data.completed) update.completed_at = new Date().toISOString();
    const { error: updateErr } = await supabase
      .from("tournament_matches")
      .update(update)
      .eq("id", data.match_id);
    if (updateErr) throw new Error(updateErr.message);

    // T003-013 / FR-003-012: Winner progression into next match for single_elim
    if (data.completed && tFormat === "single_elim") {
      // Derive the winner through the deterministic pure guard, not an inline
      // ternary. knockoutWinner fails closed (null) on a cross-match result,
      // non-integer/negative scores, a draw, and empty slots — so completing a
      // match whose teams were never filled cannot advance a null into the
      // next round. A single-sided slot is a bye: the present team advances.
      const homeId = currentMatch.home_team_id as string | null;
      const awayId = currentMatch.away_team_id as string | null;
      const winnerTeamId = knockoutWinner(
        {
          id: currentMatch.id,
          round: (currentMatch.round as number) ?? 1,
          position: (currentMatch.bracket_slot as number) ?? 0,
          home_id: homeId,
          away_id: awayId,
          bye: (!!homeId && !awayId) || (!homeId && !!awayId),
        },
        { match_id: data.match_id, home_score: data.home_score, away_score: data.away_score },
      );
      if (!winnerTeamId) {
        throw new Error(
          "Cannot complete: no decisive winner (both teams must be set and scores must decide)",
        );
      }
      const winnerClub = winnerTeamId === homeId ? currentMatch.home_club : currentMatch.away_club;

      if (currentMatch.next_match_id) {
        const { data: nextMatch, error: nextErr } = await supabase
          .from("tournament_matches")
          .select("id")
          .eq("id", currentMatch.next_match_id)
          .maybeSingle();
        if (nextErr || !nextMatch) {
          throw new Error(
            `next_match_not_found: Target match ${currentMatch.next_match_id} does not exist`,
          );
        }

        const nextPatch =
          (currentMatch.bracket_slot ?? 0) % 2 === 0
            ? { home_team_id: winnerTeamId, home_club: winnerClub }
            : { away_team_id: winnerTeamId, away_club: winnerClub };

        const { error: progErr } = await supabase
          .from("tournament_matches")
          .update(nextPatch)
          .eq("id", currentMatch.next_match_id);
        if (progErr) throw new Error(`progression_failed: ${progErr.message}`);
      }
    }

    if (data.completed && currentMatch.tournament_id) {
      const { count: pending } = await supabase
        .from("tournament_matches")
        .select("id", { count: "exact", head: true })
        .eq("tournament_id", currentMatch.tournament_id)
        .is("completed_at", null);
      if ((pending ?? 0) === 0) {
        await supabase
          .from("tournaments")
          .update({ status: "completed" })
          .eq("id", currentMatch.tournament_id);

        // Champion celebration (idempotent via tournament_id PK)
        const { data: finalMatch } = await supabase
          .from("tournament_matches")
          .select("home_team_id, away_team_id, home_score, away_score")
          .eq("tournament_id", currentMatch.tournament_id)
          .not("completed_at", "is", null)
          .order("round", { ascending: false })
          .order("completed_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        const fm: any = finalMatch;
        const winnerTeamId =
          fm && fm.home_score != null && fm.away_score != null && fm.home_score !== fm.away_score
            ? fm.home_score > fm.away_score
              ? fm.home_team_id
              : fm.away_team_id
            : null;
        if (winnerTeamId) {
          const { data: team } = await supabase
            .from("tournament_teams")
            .select("captain_id")
            .eq("id", winnerTeamId)
            .maybeSingle();
          const winnerUserId = (team as any)?.captain_id ?? null;
          if (winnerUserId) {
            try {
              await supabase.from("tournament_celebrations").insert({
                tournament_id: currentMatch.tournament_id,
                winner_user_id: winnerUserId,
              } as any);
            } catch {
              /* idempotent: ON CONFLICT noop */
            }
            try {
              await supabase.from("admin_audit_log").insert({
                action: "tournament.champion_celebrated",
                target_type: "tournament",
                target_id: currentMatch.tournament_id,
                metadata: { winner_user_id: winnerUserId } as any,
              } as any);
            } catch {
              /* audit best-effort */
            }
          }
        }
      }
    }
    return { ok: true };
  });

export const getLeaderboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ tournament_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: matches } = await supabase
      .from("tournament_matches")
      .select("mvp_user_id, home_team_id, away_team_id, home_score, away_score, completed_at")
      .eq("tournament_id", data.tournament_id)
      .not("completed_at", "is", null);

    const mvpCounts = new Map<string, number>();
    for (const m of matches ?? []) {
      if (m.mvp_user_id) mvpCounts.set(m.mvp_user_id, (mvpCounts.get(m.mvp_user_id) ?? 0) + 1);
    }
    const userIds = [...mvpCounts.keys()];
    let profiles: { id: string; display_name: string | null; avatar_url: string | null }[] = [];
    if (userIds.length) {
      const { data: ps } = await supabase
        .from("profiles")
        .select("id, display_name, avatar_url")
        .in("id", userIds);
      profiles = ps ?? [];
    }
    const profById = new Map(profiles.map((p) => [p.id, p]));
    const mvps = [...mvpCounts.entries()]
      .map(([id, count]) => ({
        user_id: id,
        count,
        display_name: profById.get(id)?.display_name ?? "Player",
        avatar_url: profById.get(id)?.avatar_url ?? null,
      }))
      .sort((a, b) => b.count - a.count);

    return { mvps };
  });

export const castMvpVote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        match_id: z.string().uuid(),
        candidate_user_id: z.string().uuid(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase.from("tournament_mvp_votes").insert({
      match_id: data.match_id,
      voter_id: userId,
      candidate_user_id: data.candidate_user_id,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ═══════════════════════════════════════════════════════════════════════════
// T003-014: Competitor dispute submission and audited staff resolution
// ═══════════════════════════════════════════════════════════════════════════

export const submitTournamentMatchDispute = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        match_id: z.string().uuid(),
        dispute_note: z.string().min(3).max(500),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: match, error: mErr } = await supabase
      .from("tournament_matches")
      .select("id, tournament_id, dispute_status, home_team_id, away_team_id")
      .eq("id", data.match_id)
      .maybeSingle();
    if (mErr || !match) throw new Error("Match not found");

    if ((match as any).dispute_status === "open") {
      throw new Error("A dispute is already open for this match");
    }

    const { error: uErr } = await (supabase.from("tournament_matches") as any)
      .update({
        dispute_status: "open",
        dispute_note: data.dispute_note.trim(),
        disputed_by: userId,
        disputed_at: new Date().toISOString(),
      })
      .eq("id", data.match_id);
    if (uErr) throw new Error(uErr.message);

    return { ok: true };
  });

export const resolveTournamentMatchDispute = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        match_id: z.string().uuid(),
        home_score: z.number().int().min(0),
        away_score: z.number().int().min(0),
        resolution_note: z.string().min(3).max(500),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // Staff/admin authorization check
    const { data: isAdmin, error: rErr } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (rErr || !isAdmin) throw new Error("Forbidden: admin role required");

    const { data: currentMatch, error: mErr } = await (
      supabase.from("tournament_matches") as any
    )
      .select(
        "id, tournament_id, round, bracket_slot, home_team_id, away_team_id, home_club, away_club, next_match_id, home_score, away_score, dispute_status, tournaments!inner(format)",
      )
      .eq("id", data.match_id)
      .single();
    if (mErr || !currentMatch) throw new Error("Match not found");

    // Same rule as updateMatchScore: a knockout match cannot end level, and a
    // staff resolution must not be the path around it. Without this, resolving
    // a dispute 2-2 on a single_elim match writes a draw the bracket cannot
    // advance (knockoutWinner returns null) while stamping completed_at.
    const disputeFormat = (currentMatch as any).tournaments?.format;
    if (
      disputeFormat === "single_elim" &&
      data.home_score === data.away_score
    ) {
      throw new Error("Knockout matches cannot end in a tie");
    }

    const before = {
      home_score: currentMatch.home_score,
      away_score: currentMatch.away_score,
      dispute_status: (currentMatch as any).dispute_status,
    };
    const after = {
      home_score: data.home_score,
      away_score: data.away_score,
      dispute_status: "resolved",
    };

    const resolvedAt = new Date().toISOString();
    const { error: uErr } = await (supabase.from("tournament_matches") as any)
      .update({
        home_score: data.home_score,
        away_score: data.away_score,
        completed_at: resolvedAt,
        dispute_status: "resolved",
        resolution_note: data.resolution_note.trim(),
        resolved_by: userId,
        resolved_at: resolvedAt,
      })
      .eq("id", data.match_id);
    if (uErr) throw new Error(uErr.message);

    // Write audited decision to admin_audit_log
    try {
      await supabase.from("admin_audit_log").insert({
        action: "tournament.match_dispute_resolved",
        actor_id: userId,
        resource_type: "tournament_match",
        resource_id: data.match_id,
        metadata: {
          before: before,
          after: after,
          reason: data.resolution_note.trim(),
          resolved_at: resolvedAt,
        },
      } as never);
    } catch (e) {
      console.warn("[dispute] audit log insert failed", e);
    }

    return { ok: true, before, after };
  });
