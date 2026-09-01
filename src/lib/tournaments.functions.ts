import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertCanOrganize } from "@/lib/organizer-capability";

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
      })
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
      .select("max_teams, status")
      .eq("id", data.tournament_id)
      .single();
    if (!t) throw new Error("Tournament not found");
    if (t.status !== "open") throw new Error("Registration closed");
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
        // Generating deletes every match in the tournament. Once results
        // exist that is destroying the competition, so it takes a second,
        // deliberate answer.
        replace_completed: z.boolean().default(false),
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

    // This delete takes the whole bracket — scores, MVP votes and the
    // next_match_id progression chain included. The console only offers the
    // button while status is 'open', but the button is not the boundary: this
    // is a POST server fn any host can call, and generateBracket itself sets
    // the tournament live. Count what would be lost, here, on the server.
    const { count: completedCount } = await supabase
      .from("tournament_matches")
      .select("id", { count: "exact", head: true })
      .eq("tournament_id", data.tournament_id)
      // A score entered but not yet marked complete is still a result someone
      // played for, so count those too.
      .or("completed_at.not.is.null,home_score.not.is.null");
    const completed = completedCount ?? 0;
    if (completed > 0 && !data.replace_completed) {
      throw new Error(
        `${completed} match${completed === 1 ? " has" : "es have"} already been played. ` +
          "Regenerating the bracket would erase them and restart the tournament.",
      );
    }

    await supabase.from("tournament_matches").delete().eq("tournament_id", data.tournament_id);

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
    return { ok: true, replacedCompleted: completed };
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

    if (data.completed) {
      const { data: m } = await supabase
        .from("tournament_matches")
        .select("tournament_id")
        .eq("id", data.match_id)
        .single();
      if (m?.tournament_id) {
        const { data: t } = await supabase
          .from("tournaments")
          .select("format")
          .eq("id", m.tournament_id)
          .single();
        if (t?.format === "single_elim" && data.home_score === data.away_score) {
          throw new Error("Knockout matches cannot end in a tie");
        }
      }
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
    const { data: updated, error } = await supabase
      .from("tournament_matches")
      .update(update)
      .eq("id", data.match_id)
      .select("tournament_id")
      .single();
    if (error) throw new Error(error.message);

    if (data.completed && updated?.tournament_id) {
      const { count: pending } = await supabase
        .from("tournament_matches")
        .select("id", { count: "exact", head: true })
        .eq("tournament_id", updated.tournament_id)
        .is("completed_at", null);
      if ((pending ?? 0) === 0) {
        await supabase
          .from("tournaments")
          .update({ status: "completed" })
          .eq("id", updated.tournament_id);

        // Champion celebration (idempotent via tournament_id PK)
        const { data: finalMatch } = await supabase
          .from("tournament_matches")
          .select("home_team_id, away_team_id, home_score, away_score")
          .eq("tournament_id", updated.tournament_id)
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
                tournament_id: updated.tournament_id,
                winner_user_id: winnerUserId,
              } as any);
            } catch {
              /* idempotent: ON CONFLICT noop */
            }
            try {
              await supabase.from("admin_audit_log").insert({
                action: "tournament.champion_celebrated",
                target_type: "tournament",
                target_id: updated.tournament_id,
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
