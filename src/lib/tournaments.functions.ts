import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertCanOrganize } from "@/lib/organizer-capability";
import { knockoutWinner, nextSeed, seededRoundOneSlots } from "@/lib/tournament-bracket";
import { hasCompetitionRole } from "@/lib/competition-roles";
import {
  CLUB_TOURNAMENT_REFUSED_MESSAGE,
  decideClubTournamentCreate,
} from "@/lib/tournaments/club-tournament-create";
import { readClubCreateFlag, type FlagReadClient } from "@/lib/leagues/club-league-create";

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

    // If a club_id is provided, verify the caller is an admin/owner of that
    // club. Without this, any organizer could attach a tournament to an
    // arbitrary club and trigger club-wide notification blasts.
    if (data.club_id) {
      const { data: clubRole } = await supabaseAdmin
        .from("club_members")
        .select("role")
        .eq("club_id", data.club_id)
        .eq("user_id", userId)
        .in("role", ["owner", "admin"])
        .maybeSingle();
      if (!clubRole) {
        throw new Error("You must be a club owner or admin to create a tournament for this club.");
      }

      // T011 (026 N1): a club-scoped tournament obeys the same switch as a
      // club-scoped league. A club admin with the switch OFF gets the fixed
      // message and no write; ILWIR staff keep the path they use to set
      // competitions up. `assertCanOrganize` above is not this gate — it asks
      // whether the caller may organise at all, not whether a club may create.
      const isCompetitionStaff = await hasCompetitionRole(async (role) =>
        await supabase.rpc("has_role", { _user_id: userId, _role: role }));
      const decision = decideClubTournamentCreate({
        isStaff: isCompetitionStaff,
        flagOn: isCompetitionStaff
          ? false
          : await readClubCreateFlag(supabaseAdmin as unknown as FlagReadClient),
      });
      if (!decision.allowed) throw new Error(CLUB_TOURNAMENT_REFUSED_MESSAGE);
    }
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
    const rows: Array<{ user_id: string; type: string; title: string; body: string; link: string }> = (members ?? [])
      .map((m: { user_id: string }) => m.user_id)
      .filter((uid: string) => uid && uid !== args.organizerId)
      .map((uid: string) => ({
        user_id: uid,
        type: "club_competition_published",
        title: `New ${args.compKind} in ${clubName}`,
        body: `${who} launched ${args.compName} in ${clubName}`,
        link: args.link,
      }));
    if (rows.length) {
      const { createBellNotification } = await import("@/lib/bell-notification.server");
      await Promise.all(
        rows.map((r) =>
          createBellNotification({
            userId: r.user_id,
            type: r.type,
            title: r.title,
            body: r.body,
            link: r.link,
            logTag: "notifyClubCompetitionPublished",
          }),
        ),
      );
    }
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
    // Seeds are registration order and double as the draw seed, so the next one
    // is one past the highest already assigned — not the team count. A captain
    // withdrawing before the draw deletes their team row, and counting would
    // hand the next entrant a number someone already holds: two teams then
    // render the same "#N" and the order between them is decided by nothing.
    const { data: seedRows } = await supabase
      .from("tournament_teams")
      .select("seed")
      .eq("tournament_id", data.tournament_id);
    const count = (seedRows ?? []).length;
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
    if (count >= t.max_teams) throw new Error("Tournament full");

    const { data: team, error } = await supabase
      .from("tournament_teams")
      .insert({
        tournament_id: data.tournament_id,
        name: data.name,
        club_id: data.club_id ?? null,
        captain_id: userId,
        seed: nextSeed((seedRows ?? []).map((r: any) => r.seed)),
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
      .select(
        "id, round, bracket_slot, home_team_id, away_team_id, home_club, away_club, completed_at, next_match_id",
      )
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
        !m.completed_at && (m.home_team_id === data.team_id || m.away_team_id === data.team_id),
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
              throw new Error(
                "Failed to advance opponent to next match: unauthorized or match not found",
              );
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
              throw new Error(
                "Failed to advance opponent to next match: unauthorized or match not found",
              );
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

type MatchForAdvance = {
  id: string;
  round: number | null;
  bracket_slot: number | null;
  home_team_id: string | null;
  away_team_id: string | null;
  home_club: string | null;
  away_club: string | null;
  next_match_id: string | null;
};

/**
 * Move a knockout winner into its next-round slot.
 *
 * Shared by score entry and dispute resolution: a match decided by staff must
 * move the bracket exactly as a match decided by the organizer does. Resolving
 * a dispute used to write the score and stop, which left the winner's slot in
 * the next round empty for good — the bracket stalled and the tournament could
 * never reach completed.
 *
 * The winner is derived through the deterministic pure guard, never an inline
 * ternary. knockoutWinner fails closed (null) on a cross-match result,
 * non-integer or negative scores, a draw and empty slots, and a single-sided
 * slot is a bye whose present side advances. A completed knockout match with no
 * derivable winner is refused rather than silently leaving the draw stuck.
 */
async function advanceKnockoutWinner(
  supabase: any,
  match: MatchForAdvance,
  result: { match_id: string; home_score: number; away_score: number },
): Promise<string> {
  const homeId = match.home_team_id;
  const awayId = match.away_team_id;
  const winnerTeamId = knockoutWinner(
    {
      id: match.id,
      round: match.round ?? 1,
      position: match.bracket_slot ?? 0,
      home_id: homeId,
      away_id: awayId,
      bye: (!!homeId && !awayId) || (!homeId && !!awayId),
    },
    result,
  );
  if (!winnerTeamId) {
    throw new Error(
      "Cannot complete: no decisive winner (both teams must be set and scores must decide)",
    );
  }
  const winnerClub = winnerTeamId === homeId ? match.home_club : match.away_club;

  if (match.next_match_id) {
    const { data: nextMatch, error: nextErr } = await supabase
      .from("tournament_matches")
      .select("id, home_team_id, away_team_id")
      .eq("id", match.next_match_id)
      .maybeSingle();
    if (nextErr || !nextMatch) {
      throw new Error(`next_match_not_found: Target match ${match.next_match_id} does not exist`);
    }

    // ONE writer for the next slot.
    //
    // The trigger `tournament_match_advance_winner` (20260823151000:41-56) has
    // ALREADY placed the winner by the time this runs — it fires on the match
    // UPDATE above and claims the HOME slot if free (and the winner is not
    // already the away side), otherwise the AWAY slot. This app write places by
    // SLOT PARITY instead. The two disagree: when the odd-slot feeder finishes
    // first the trigger puts the winner in `home`, and parity then also writes
    // it to `away` — the same team occupying BOTH slots of the next match.
    //
    // The trigger is the DB-level authority and cannot be bypassed from here, so
    // this write only proceeds when the winner is not already placed. That keeps
    // progression working in an environment where the trigger is absent, without
    // double-filling where it is present.
    const alreadyPlaced =
      (nextMatch as any).home_team_id === winnerTeamId ||
      (nextMatch as any).away_team_id === winnerTeamId;

    if (!alreadyPlaced) {
      const nextPatch =
        (match.bracket_slot ?? 0) % 2 === 0
          ? { home_team_id: winnerTeamId, home_club: winnerClub }
          : { away_team_id: winnerTeamId, away_club: winnerClub };

      const { error: progErr } = await supabase
        .from("tournament_matches")
        .update(nextPatch)
        .eq("id", match.next_match_id);
      if (progErr) throw new Error(`progression_failed: ${progErr.message}`);
    }
  }
  return winnerTeamId;
}

/**
 * Close the tournament once nothing is left to play, and crown the champion.
 *
 * Shared for the same reason as advanceKnockoutWinner: a final decided by a
 * staff dispute resolution must produce the same completed tournament and the
 * same champion celebration as one decided by the organizer.
 */
async function completeTournamentIfDone(supabase: any, tournamentId: string) {
  const { count: pending } = await supabase
    .from("tournament_matches")
    .select("id", { count: "exact", head: true })
    .eq("tournament_id", tournamentId)
    .is("completed_at", null);
  if ((pending ?? 0) !== 0) return { completed: false as const, winnerTeamId: null };

  await supabase.from("tournaments").update({ status: "completed" }).eq("id", tournamentId);

  // Champion celebration (idempotent via tournament_id PK)
  const { data: finalMatch } = await supabase
    .from("tournament_matches")
    .select("home_team_id, away_team_id, home_score, away_score")
    .eq("tournament_id", tournamentId)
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
          tournament_id: tournamentId,
          winner_user_id: winnerUserId,
        } as any);
      } catch {
        /* idempotent: ON CONFLICT noop */
      }
      try {
        await supabase.from("admin_audit_log").insert({
          // NIL uuid: the celebration is machine-triggered at completion. No human identity
          // exists at this point. NIL means exactly that - never "we did not look".
          actor_id: "00000000-0000-0000-0000-000000000000",
          action: "tournament.champion_celebrated",
          resource_type: "tournaments",
          resource_id: tournamentId,
          metadata: { winner_user_id: winnerUserId },
        } as never);
      } catch (e) {
        // Loud, and still non-blocking: the tournament is complete either way, but a missing
        // audit row must not be silent again.
        console.error("[tournament] champion audit insert failed", {
          tournament_id: tournamentId,
          winner_user_id: winnerUserId,
          error: (e as Error)?.message ?? String(e),
        });
      }
    }
  }
  return { completed: true as const, winnerTeamId: winnerTeamId as string | null };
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

    // Seed order decides the draw, so it is computed here rather than trusted
    // to SELECT order: a NULL seed sorts last in Postgres, and a duplicate seed
    // (possible before seeds were assigned from the high-water mark) leaves the
    // order between those two teams to the planner. Seed, then id, is stable.
    const ordered = [...teams].sort(
      (a, b) =>
        Number(a.seed ?? Number.MAX_SAFE_INTEGER) - Number(b.seed ?? Number.MAX_SAFE_INTEGER) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );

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
      const size = nextPow2(ordered.length);
      // Standard seeding, adjacent-pair form: slot 2i plays slot 2i+1, so
      // 1v8 / 4v5 / 2v7 / 3v6 for an eight-draw and byes to the top seeds.
      // See seededRoundOneSlots — the previous sequential fill (1v2, 3v4) gave
      // the bye to the lowest seed and knocked the top two seeds out against
      // each other in round one.
      const slotSeeds = seededRoundOneSlots(size);
      const slots: ((typeof ordered)[number] | null)[] = [];
      for (let i = 0; i < size; i++) slots.push(ordered[slotSeeds[i] - 1] ?? null);

      const rounds: { id: string; round: number; slot: number }[][] = [];
      let prev: { id: string; round: number; slot: number }[] = [];
      let round = 1;
      let count = size / 2;
      while (count >= 1) {
        const created: { id: string; round: number; slot: number }[] = [];
        for (let i = 0; i < count; i++) {
          const home = round === 1 ? slots[i * 2] : null;
          const away = round === 1 ? slots[i * 2 + 1] : null;
          // No phantom rows: an all-null first-round pairing is unplayable AND
          // uncompletable — knockoutWinner refuses empty slots — so it would
          // sit pending forever and the tournament could never reach
          // completed/champion. Standard seeding (seededRoundOneSlots) spreads
          // the byes beside the top seeds, so an all-null pair no longer arises;
          // this stays as the backstop for a draw built any other way.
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
      const arr = ordered.slice();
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
    const { supabase, userId } = context;

    const { data: currentMatch, error: matchErr } = await supabase
      .from("tournament_matches")
      .select(
        "id, tournament_id, round, bracket_slot, home_team_id, away_team_id, home_club, away_club, next_match_id, tournaments!inner(format, created_by, club_id)",
      )
      .eq("id", data.match_id)
      .maybeSingle();
    if (matchErr || !currentMatch) throw new Error("Match not found");

    // Authorization: only the tournament creator, a club admin/owner (if the
    // tournament is club-affiliated), or a platform competition role may enter
    // scores. The canonical competition role set is COMPETITION_ROLES =
    // ["admin", "super_admin", "tournament_manager"] (src/lib/mcp/tools/_staff.ts).
    // tournament_manager -> tournaments.write is the canonical staff contract.
    const tournament = (currentMatch as any).tournaments;
    const isCreator = tournament?.created_by === userId;
    let isAuthorized = isCreator;
    if (!isAuthorized && tournament?.club_id) {
      const { data: clubRole } = await supabase
        .from("club_members")
        .select("role")
        .eq("club_id", tournament.club_id)
        .eq("user_id", userId)
        .in("role", ["owner", "admin"])
        .maybeSingle();
      isAuthorized = !!clubRole;
    }
    if (!isAuthorized) {
      isAuthorized = await hasCompetitionRole(async (role) =>
        await supabase.rpc("has_role", { _user_id: userId, _role: role }));
    }
    if (!isAuthorized) {
      throw new Error("Only the tournament organizer, club admin, or competition staff can update match scores.");
    }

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
      await advanceKnockoutWinner(supabase, currentMatch as unknown as MatchForAdvance, {
        match_id: data.match_id,
        home_score: data.home_score,
        away_score: data.away_score,
      });
    }

    if (data.completed && currentMatch.tournament_id) {
      await completeTournamentIfDone(supabase, currentMatch.tournament_id as string);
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

    // Only a participant in THIS match (or staff) may open a dispute.
    //
    // The RLS policy on tournament_matches ("matches admin manage") does not
    // cover a non-manager, and this handler had no check of its own — so any
    // authenticated user could open a dispute on any match. That became
    // consequential once a resolved dispute started advancing the bracket:
    // an outsider could freeze a match, or bait staff into a ruling.
    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });

    let authorized = !!isAdmin;
    if (!authorized) {
      const teamIds = [(match as any).home_team_id, (match as any).away_team_id].filter(
        (id: unknown): id is string => typeof id === "string" && id.length > 0,
      );
      if (teamIds.length > 0) {
        const { data: captainRows } = await supabase
          .from("tournament_teams")
          .select("id")
          .in("id", teamIds)
          .eq("captain_id", userId);
        authorized = ((captainRows as unknown[] | null) ?? []).length > 0;
      }
    }
    if (!authorized) {
      throw new Error("Forbidden: only a participant in this match may open a dispute");
    }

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

    const { data: currentMatch, error: mErr } = await (supabase.from("tournament_matches") as any)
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
    if (disputeFormat === "single_elim" && data.home_score === data.away_score) {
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

    // A disputed knockout is still a knockout. Writing the resolved score and
    // stopping here left the winner's slot in the next round empty for good:
    // the bracket stalled mid-tournament and, when the dispute was the final,
    // the tournament never reached completed and no champion was ever crowned.
    // Same two steps the organizer's score entry runs, in the same order.
    if (disputeFormat === "single_elim") {
      await advanceKnockoutWinner(supabase, currentMatch as unknown as MatchForAdvance, {
        match_id: data.match_id,
        home_score: data.home_score,
        away_score: data.away_score,
      });
    }
    if (currentMatch.tournament_id) {
      await completeTournamentIfDone(supabase, currentMatch.tournament_id as string);
    }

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
