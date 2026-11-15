/**
 * Session wrap-up + player MVP voting.
 *
 * Handles the real-world case where scores/MVP were never entered live.
 * Voting opens for 48h on any completed session. The host and joined players cast
 * one ballot each, playing hosts can be nominated, and auto-close resolves MVP gracefully
 * (zero votes is fine — session is DONE on attendance alone).
 *
 * Reuses the existing award_xp RPC and session_mvp_awards table so profile
 * MVP counts and the mvp leaderboard read from ONE source of truth.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { acceptedAttendanceUserIds, mvpVoteRoll } from "@/lib/sessions/attendance-verification";
import { canCastMvpBallot, eligibleMvpPlayerIds } from "@/lib/sessions/mvp-eligibility";

const VOTE_WINDOW_HOURS = 48;
const MVP_VOTE_XP = 5;
const MVP_WIN_XP = 25;

type Ctx = { supabase: any; userId: string };

const SessionIdInput = z.object({ session_id: z.string().uuid() });

async function loadSession(supabase: any, sessionId: string) {
  const { data, error } = await supabase
    .from("sessions")
    .select("id,title,status,visibility,host_id,mvp_user_id,mvp_resolved_at,mvp_voting_closes_at,end_at")
    .eq("id", sessionId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("session_not_found");
  return data as any;
}

/**
 * Attendance credit source of truth (T054): the set of users with an ACCEPTED
 * proof. A `review`/`reject` proof — or one the anomaly sweep downgraded from
 * accept to review — is never in this set, so it can never earn XP or count as
 * attended. Do NOT derive attendance from `session_participants.status`.
 */
async function loadAcceptedAttendance(_supabase: any, sessionId: string): Promise<Set<string>> {
  // RLS on attendance_proofs lets a regular player read ONLY their own rows,
  // so this roster must be read with the service client (server-only; the
  // caller is already authenticated and the session id is validated). Using
  // the caller's client made every other player vanish from the vote list.
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("attendance_proofs")
    .select("user_id,decision,created_at")
    .eq("session_id", sessionId);
  if (error) throw new Error(error.message);
  return acceptedAttendanceUserIds((data ?? []) as any[]);
}

/**
 * The MVP vote roll: accepted proof, OR marked attended (host / pre-proof
 * check-in) with no contradicting review/reject proof. See mvpVoteRoll.
 * Service client for the same RLS reason as loadAcceptedAttendance.
 */
async function loadVoteRoll(sessionId: string): Promise<Set<string>> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [{ data: proofs, error: pErr }, { data: parts, error: sErr }] = await Promise.all([
    supabaseAdmin
      .from("attendance_proofs")
      .select("user_id,decision,created_at")
      .eq("session_id", sessionId),
    supabaseAdmin
      .from("session_participants")
      .select("user_id,status")
      .eq("session_id", sessionId),
  ]);
  if (pErr) throw new Error(pErr.message);
  if (sErr) throw new Error(sErr.message);
  return mvpVoteRoll((proofs ?? []) as any[], (parts ?? []) as any[]);
}

/**
 * Ballot NOMINEES are confirmed joined or attended players (including the host
 * when on that roster), independently of QR proof. A vote is not attendance proof.
 * Use the private server client and disclose only opted-in/public identities.
 */
async function loadMvpNomineeRoll(sessionId: string, hostId: string | null): Promise<string[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("session_participants")
    .select("user_id,status")
    .eq("session_id", sessionId)
    .in("status", ["joined", "attended"])
    .limit(500);
  if (error) throw new Error("nominee_read_unavailable");
  return eligibleMvpPlayerIds((data ?? []) as Array<{ user_id: string | null; status: string | null }>, hostId);
}

/**
 * Open the post-session MVP voting window. Idempotent — only sets
 * mvp_voting_closes_at the first time. Notifies attended players + host.
 * Safe to call from arena finalize or from a "wrap up now" tap.
 */
export const openSessionWrapup = createServerFn({ method: "POST" })
  .inputValidator((d) => SessionIdInput.parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as Ctx;
    const s = await loadSession(supabase, data.session_id);

    // The wrap-up can open only after the actual end; authenticated public
    // viewers may initiate its 48-hour ballot, but no visitor may trigger
    // privileged afterEnd feature hooks or verify physical attendance.
    const endTime = s.end_at ? new Date(s.end_at).getTime() : NaN;
    if (s.status === "cancelled" || (s.status !== "completed" && (!Number.isFinite(endTime) || endTime > Date.now()))) {
      return { ok: false as const, error: "session_not_ended" };
    }
    // Only the host or a joined non-host player can open a post-session ballot.
    // Public viewers may still read public results; guest and outsider ballots
    // never award MVP votes or XP. QR check-in is not required.
    if (s.host_id !== userId &&
        !(await loadMvpNomineeRoll(data.session_id, s.host_id)).includes(userId)) {
      return { ok: false as const, error: "session_access_required" };
    }
    if (s.mvp_resolved_at) {
      return { ok: true, alreadyResolved: true as const };
    }
    if (s.mvp_voting_closes_at) {
      return { ok: true, alreadyOpen: true as const, closes_at: s.mvp_voting_closes_at };
    }

    // Close the vote relative to the actual session end, not the moment
    // someone happens to revisit its review link days or weeks later.
    if (!Number.isFinite(endTime) || Date.now() >= endTime + VOTE_WINDOW_HOURS * 3600_000) {
      return { ok: false as const, error: "voting_window_ended" };
    }
    const closesAt = new Date(endTime + VOTE_WINDOW_HOURS * 3600_000).toISOString();

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Atomic first opener wins. A duplicate concurrent HTTP request must not
    // re-run afterEnd hooks, notifications, or old-game processing.
    const { data: firstOpen, error: openError } = await supabaseAdmin
      .from("sessions")
      .update({ mvp_voting_closes_at: closesAt })
      .eq("id", data.session_id)
      .is("mvp_voting_closes_at", null)
      .select("id").maybeSingle();
    if (openError) return { ok: false as const, error: "voting_open_failed" };
    if (!firstOpen) return { ok: true, alreadyOpen: true as const, closes_at: closesAt };

    // Notify joined non-host players + host (best-effort). MVP voting does not
    // require an accepted QR attendance proof, unlike attendance XP.
    try {
      const { notifyUsers } = await import("@/lib/notify.server");
      const joinedPlayers = (await loadMvpNomineeRoll(data.session_id, s.host_id))
        .filter((id) => id !== s.host_id); // Host gets the separate wrap-up notification below.
      if (joinedPlayers.length) {
        await notifyUsers({
          userIds: joinedPlayers,
          category: "sessions",
          title: "🏅 Who was MVP?",
          body: `Vote for the MVP at ${s.title ?? "your session"}. (48h)`,
          url: `/sessions/${data.session_id}`,
          dedupeKey: `mvp_vote_open:${data.session_id}`,
          source: "openSessionWrapup",
        });
      }
      if (s.host_id) {
        await notifyUsers({
          userIds: [s.host_id],
          category: "sessions",
          title: "Wrap up your session",
          body: `Confirm the MVP for ${s.title ?? "your session"}.`,
          url: `/sessions/${data.session_id}`,
          dedupeKey: `mvp_wrapup_host:${data.session_id}`,
          source: "openSessionWrapup",
        });
      }
    } catch (e) {
      console.warn("[wrapup] notify failed", (e as Error).message);
    }

    // Spec 015 T061 / FR-F02 — afterEnd hooks, once the post-session wrap-up is
    // open (i.e. the session has ended). Best-effort: the runner never throws
    // and the result is ignored, so no hook can fail the wrap-up.
    if (s.host_id === userId || (await loadMvpNomineeRoll(data.session_id, s.host_id)).includes(userId)) {
      const { registerSessionFeatures } = await import("@/lib/sessions/features");
      const { runSessionHooks } = await import("@/lib/sessions/hook-runner.server");
      registerSessionFeatures();
      await runSessionHooks("afterEnd", {
        sessionId: data.session_id,
        settings: {},
        actor: { userId, role: "player" },
        phase: "afterEnd",
      });
    }

    // Only the host or a joined player reached this opener. Do not allow
    // public visitors to impersonate participants in afterEnd feature hooks.
    void userId;
    return { ok: true, opened: true as const, closes_at: closesAt };
  });

/**
 * Hosts and genuine joined non-host players can cast one ballot; no QR gate.
 * The nominees must be joined or attended players in this exact session.
 * An expression UNIQUE index enforces one ballot per user/session. All other
 * attendance and winner XP rules stay independent and proof-backed.
 */
export const castMvpVote = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        session_id: z.string().uuid(),
        nominee_user_id: z.string().uuid(),
        game_number: z.number().int().min(1).optional(),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as Ctx;
    if (data.nominee_user_id === userId) {
      return { ok: false as const, error: "no_self_vote" };
    }
    // This is one MVP ballot per SESSION, not a separate vote for every
    // numbered game. The expression unique index is the final race guard.
    if (data.game_number != null) return { ok: false as const, error: "unsupported_vote_scope" };

    const s = await loadSession(supabase, data.session_id);
    if (s.mvp_resolved_at) return { ok: false as const, error: "voting_closed" };
    if (!s.mvp_voting_closes_at) return { ok: false as const, error: "voting_not_open" };
    const now = Date.now();
    if (new Date(s.mvp_voting_closes_at).getTime() <= now) return { ok: false as const, error: "voting_expired" };
    if (!s.end_at || new Date(s.end_at).getTime() > now || s.status === "cancelled") {
      return { ok: false as const, error: "session_not_ended" };
    }
    const nominees = await loadMvpNomineeRoll(data.session_id, s.host_id);
    if (!canCastMvpBallot(userId, s.host_id, nominees)) {
      return { ok: false as const, error: "voter_not_eligible" };
    }
    if (!nominees.includes(data.nominee_user_id)) {
      return { ok: false as const, error: "invalid_nominee" };
    }

    // Service-role insertion is scoped behind authenticated session/nominee
    // checks above. The existing expression-based unique index (COALESCE
    // game_number, -1) rejects duplicate null-game ballots atomically; an
    // ordinary upsert's onConflict columns cannot match this expression index.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("session_mvp_votes").insert({
      session_id: data.session_id,
      game_number: data.game_number ?? null,
      voter_user_id: userId,
      nominee_user_id: data.nominee_user_id,
    });
    if (error) return { ok: false as const, error: error.code === "23505" ? "already_voted" : "vote_save_failed" };

    // Award engagement XP (capped once per session via xp_events idempotency).
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { logXpAwardFailure } = await import("@/lib/xp-logger.server");
      const { invalidateReputationCache } = await import("@/lib/reputation-compute.server");
      const { error: xpErr } = await supabaseAdmin.rpc("award_xp", {
        _user_id: userId,
        _amount: MVP_VOTE_XP,
        _reason: "mvp_award",
        _ref_type: "mvp_vote", // Keep vote engagement XP distinct from winner XP.
        _ref_id: data.session_id,
        _meta: { session_id: data.session_id, kind: "ballot_cast" },
      });
      if (xpErr) {
        await logXpAwardFailure(xpErr, {
          userId,
          amount: MVP_VOTE_XP,
          reason: "mvp_vote_cast",
          refType: "session",
          metadata: { session_id: data.session_id },
          source: "castMvpVote",
        });
      } else {
        // Reputation inputs changed (xp_events row + mvp count) — drop cache
        // for both the voter and the nominee so the next read recomputes.
        invalidateReputationCache(userId);
        invalidateReputationCache(data.nominee_user_id);
      }
    } catch (e) {
      console.warn("[wrapup] vote xp failed", (e as Error).message);
    }

    return { ok: true as const };
  });

/**
 * Read state: my vote, live tally with profiles, voting open?, host pick,
 * resolved MVP.
 */
export const getMvpVoteState = createServerFn({ method: "GET" })
  .inputValidator((d) => SessionIdInput.parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as Ctx;
    const s = await loadSession(supabase, data.session_id);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: votes, error: voteError } = await supabaseAdmin
      .from("session_mvp_votes")
      .select("voter_user_id,nominee_user_id,game_number")
      .eq("session_id", data.session_id)
      .is("game_number", null);
    if (voteError) throw new Error("ballot_read_unavailable");

    const tally = new Map<string, number>();
    let myVote: string | null = null;
    // Delay tally assembly until the verified nominee/voter roster is loaded.
    const allVotes = (votes ?? []) as Array<{ nominee_user_id: string; voter_user_id: string }>;

    // QR evidence is only a legacy attendance indicator, not a voting gate.
    // Nominees are joined/attended players including any participating host.
    // Voters also include the host by role; RLS hides other players, so read server-side.
    const attended = Array.from(await loadVoteRoll(data.session_id)); // verification legacy signal, never voting gate
    const nominees = await loadMvpNomineeRoll(data.session_id, s.host_id);
    let totalValidVotes = 0;
    for (const v of allVotes) {
      if (!canCastMvpBallot(v.voter_user_id, s.host_id, nominees) || !nominees.includes(v.nominee_user_id)) continue;
      tally.set(v.nominee_user_id, (tally.get(v.nominee_user_id) ?? 0) + 1);
      totalValidVotes++;
      if (v.voter_user_id === userId) myVote = v.nominee_user_id;
    }
    const mayReadRoster = s.host_id === userId || nominees.includes(userId) || attended.includes(userId);
    const mayShowBallot = s.visibility === "public" || mayReadRoster;
    const profileIds = mayShowBallot
      ? Array.from(new Set<string>([...nominees, ...tally.keys(), ...(s.mvp_user_id ? [s.mvp_user_id] : [])]))
      : [];
    let pmap = new Map<string, any>();
    if (profileIds.length) {
      const { data: profs, error: profileError } = await supabaseAdmin
        .from("profiles")
        .select("id,display_name,avatar_url,display_tier,is_public")
        .in("id", profileIds);
      if (profileError) throw new Error("nominee_profiles_unavailable");
      pmap = new Map(((profs ?? []) as any[]).map((p) => [p.id, p]));
    }
    const publicNominee = (uid: string) => {
      const profile = pmap.get(uid);
      const canShow = mayReadRoster || profile?.is_public === true;
      return {
        user_id: uid,
        display_name: canShow ? (profile?.display_name ?? "Player") : "Player " + (nominees.indexOf(uid) + 1),
        avatar_url: canShow ? (profile?.avatar_url ?? null) : null,
        tier: canShow ? (profile?.display_tier ?? null) : null,
      };
    };

    const tallyArr = Array.from(tally.entries())
      .map(([uid, count]) => ({ ...publicNominee(uid), count }))
      .sort((a, b) => b.count - a.count);

    const eligibleNominees = (mayShowBallot ? nominees : [])
      .filter((id) => id !== userId)
      .map(publicNominee);

    const iAmAttended = attended.includes(userId);
    const closesAt = s.mvp_voting_closes_at as string | null;
    const isOpen = s.status !== "cancelled" && !s.mvp_resolved_at && !!closesAt && new Date(closesAt).getTime() > Date.now();

    return {
      session_id: data.session_id,
      status: s.status as string,
      host_id: s.host_id as string,
      is_host: s.host_id === userId,
      i_am_mvp: !!s.mvp_user_id && s.mvp_user_id === userId,
      voting_open: isOpen,
      can_open_voting: (s.host_id === userId || nominees.includes(userId)) && !s.mvp_resolved_at && !closesAt && !!s.end_at &&
        Date.now() >= new Date(s.end_at).getTime() &&
        Date.now() < new Date(s.end_at).getTime() + VOTE_WINDOW_HOURS * 3600_000,
      voting_closes_at: closesAt,
      resolved: !!s.mvp_resolved_at,
      resolved_at: (s.mvp_resolved_at as string | null) ?? null,
      mvp_user_id: mayShowBallot ? ((s.mvp_user_id as string | null) ?? null) : null,
      mvp_profile: mayShowBallot && s.mvp_user_id ? publicNominee(s.mvp_user_id) : null,
      my_vote: myVote,
      i_am_attended: iAmAttended,
      can_vote: isOpen && canCastMvpBallot(userId, s.host_id, nominees),
      tally: mayShowBallot ? tallyArr : [],
      eligible_nominees: eligibleNominees,
      total_votes: mayShowBallot ? totalValidVotes : 0,
    };
  });

/**
 * MVP is selected by the system after the voting deadline, never by a host.
 * The original authenticated endpoint remains as a safe, non-mutating response
 * for old clients. Only the cron-authenticated server helper can settle MVP.
 */
export const resolveSessionMvp = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        session_id: z.string().uuid(),
        mvp_user_id: z.string().uuid().nullable().optional(),
      })
      .parse(d),
  )
  .middleware([requireSupabaseAuth])
  .handler(async () => ({ ok: false as const, error: "automatic_resolution_only" as const }));

/**
 * Shared internal resolver — also used by the auto-close cron via admin
 * client. Kept exported so cron + serverFn share one code path.
 */
export async function _resolveSessionMvpInternal(
  supabase: any,
  args: {
    session_id: string;
    mvp_user_id: string | null;
    auto_close: boolean;
    caller_user_id: string | null;
  },
) {
  const s = await loadSession(supabase, args.session_id);
  if (s.mvp_resolved_at) {
    return { ok: true as const, alreadyResolved: true, mvp_user_id: s.mvp_user_id };
  }

  // No authenticated actor or direct nominee can settle the award. Only the
  // authenticated server cron may finalize after the 48-hour deadline.
  if (!args.auto_close || args.caller_user_id || args.mvp_user_id) {
    return { ok: false as const, error: "automatic_resolution_only" };
  }
  if (!s.mvp_voting_closes_at || !Number.isFinite(Date.parse(s.mvp_voting_closes_at)) || Date.parse(s.mvp_voting_closes_at) > Date.now()) {
    return { ok: false as const, error: "voting_not_closed" };
  }
  let winner: string | null = null;
  {
    const nominees = await loadMvpNomineeRoll(args.session_id, s.host_id);
    const { data: votes, error: tallyError } = await supabase
      .from("session_mvp_votes")
      .select("voter_user_id,nominee_user_id,created_at")
      .eq("session_id", args.session_id)
      .is("game_number", null);
    if (tallyError) return { ok: false as const, error: "votes_unavailable" as const };

    const counts = new Map<string, number>();
    const firstSeen = new Map<string, number>();
    for (const v of (votes ?? []) as any[]) {
      // Reject outsider or nonjoined organizer nominee votes; joined hosts are eligible.
      if (!canCastMvpBallot(v.voter_user_id, s.host_id, nominees) || !nominees.includes(v.nominee_user_id)) continue;
      counts.set(v.nominee_user_id, (counts.get(v.nominee_user_id) ?? 0) + 1);
      const t = new Date(v.created_at).getTime();
      if (t < (firstSeen.get(v.nominee_user_id) ?? Infinity)) firstSeen.set(v.nominee_user_id, t);
    }

    if (counts.size > 0) {
      let max = 0;
      for (const n of counts.values()) if (n > max) max = n;
      const tied = Array.from(counts.entries())
        .filter(([, n]) => n === max)
        .map(([uid]) => uid);
      if (tied.length === 1) {
        winner = tied[0];
      } else {
        // Deterministic published tie rule: earliest valid vote for a tied
        // candidate, then stable candidate ID if timestamps match.
        tied.sort((a, b) =>
          (firstSeen.get(a) ?? Infinity) - (firstSeen.get(b) ?? Infinity) || a.localeCompare(b),
        );
        winner = tied[0];
      }
    }
    // counts.size === 0 → winner stays null (graceful "no MVP")
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  // Attendance credit for the winner must come from an ACCEPTED proof (T054).
  const accepted = await loadAcceptedAttendance(supabaseAdmin, args.session_id);

  // The PostgreSQL SECURITY DEFINER RPC commits the resolved marker and
  // winner award in ONE transaction. A failed award rolls the marker back,
  // making a later cron attempt safe and preserving the existing winner.
  const { data: settlementRows, error: settleError } = await (supabaseAdmin as any)
    .rpc("settle_session_mvp_atomic", {
      _session_id: args.session_id,
      _winner_user_id: winner,
    });
  if (settleError) {
    console.error("[wrapup] atomic MVP settlement failed", settleError.message);
    return { ok: false as const, error: "resolution_write_failed" as const };
  }
  const settlement = (settlementRows as Array<{
    settled: boolean;
    award_inserted: boolean;
    final_winner_user_id: string | null;
    resolved_at: string;
  }> | null)?.[0];
  if (!settlement) return { ok: false as const, error: "resolution_write_failed" as const };
  if (!settlement.settled) {
    return { ok: true as const, alreadyResolved: true as const, mvp_user_id: settlement.final_winner_user_id };
  }
  const resolvedAt = settlement.resolved_at;

  if (winner) {
    const wasNewAward = settlement.award_inserted;

    // MVP win XP via existing award_xp RPC — ONLY when the winner holds an
    // ACCEPTED proof (T054). A review/reject or anomaly-downgraded proof never
    // settles XP. award_xp is idempotent (xp_events ON CONFLICT DO NOTHING),
    // so a repeated resolve cannot double-award.
    if (accepted.has(winner)) {
      try {
        const { logXpAwardFailure } = await import("@/lib/xp-logger.server");
        const { error: xpErr } = await supabaseAdmin.rpc("award_xp", {
          _user_id: winner,
          _amount: MVP_WIN_XP,
          _reason: "mvp_award",
          // Distinct from legacy vote XP (formerly also mvp_award/session).
          // This keeps the earned winner reward idempotent even for an older
          // unresolved match where the nominee already voted.
          _ref_type: "mvp_win",
          _ref_id: args.session_id,
          _meta: { session_id: args.session_id },
        });
        if (xpErr) {
          await logXpAwardFailure(xpErr, {
            userId: winner,
            amount: MVP_WIN_XP,
            reason: "session_mvp_resolved",
            refType: "session",
            metadata: { session_id: args.session_id },
            source: "resolveSessionMvp",
          });
        }
      } catch (e) {
        console.warn("[wrapup] mvp xp failed", (e as Error).message);
      }
    }

    // Refresh MVP leaderboard (same path arena finalize uses).
    try {
      await supabaseAdmin.rpc("refresh_leaderboards");
    } catch (e) {
      console.warn("[wrapup] refresh_leaderboards failed", (e as Error).message);
    }

    // Durable in-app bell once for the new award. Push/email use a separate
    // preference-aware, deduplicated notification dispatcher below.
    if (wasNewAward) {
      const { createBellNotification } = await import("@/lib/bell-notification.server");
      await createBellNotification({
        userId: winner,
        type: "session_mvp_awarded",
        title: "🏆 You are the session MVP!",
        body: `Your teammates voted you MVP at ${s.title ?? "the match"}.`,
        link: `/sessions/${args.session_id}/review`,
        logTag: "session.mvp_auto_resolved",
      });
    }
    // Notify winner + participants.
    try {
      const { notifyUsers } = await import("@/lib/notify.server");
      // Do not send private team recognition to left/kicked/waitlisted
      // accounts; the joined/attended roll is the authority here.
      const { data: parts } = await supabaseAdmin
        .from("session_participants")
        .select("user_id,status")
        .eq("session_id", args.session_id)
        .in("status", ["joined", "attended"]);
      const ids = ((parts ?? []) as Array<{ user_id: string | null }>).map((p) => p.user_id)
        .filter((id): id is string => typeof id === "string" && id.length > 0);
      await notifyUsers({
        userIds: [winner],
        category: "achievements",
        title: "👑 You were voted MVP!",
        body: `Players voted you MVP at ${s.title ?? "the session"}.`,
        url: `/sessions/${args.session_id}`,
        dedupeKey: `mvp_won:${args.session_id}:${winner}`,
        event: "session_mvp_awarded", // FCM or transactional email fallback; never both.
        source: "resolveSessionMvp",
      });
      const others = ids.filter((id) => id !== winner);
      if (others.length) {
        await notifyUsers({
          userIds: others,
          category: "sessions",
          title: "🏅 Session MVP revealed",
          body: `The MVP at ${s.title ?? "the session"} has been chosen.`,
          url: `/sessions/${args.session_id}`,
          dedupeKey: `mvp_revealed:${args.session_id}`,
          source: "resolveSessionMvp",
        });
      }
    } catch (e) {
      console.warn("[wrapup] notify failed", (e as Error).message);
    }
  }

  return {
    ok: true as const,
    mvp_user_id: winner,
    resolved_at: resolvedAt,
  };
}
