/**
 * Session wrap-up + player MVP voting.
 *
 * Handles the real-world case where scores/MVP were never entered live.
 * Voting opens for 48h on any completed session, attended players cast one
 * vote each, host may pick directly, auto-close resolves MVP gracefully
 * (zero votes is fine — session is DONE on attendance alone).
 *
 * Reuses the existing award_xp RPC and session_mvp_awards table so profile
 * MVP counts and the mvp leaderboard read from ONE source of truth.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { acceptedAttendanceUserIds, mvpVoteRoll } from "@/lib/sessions/attendance-verification";

const VOTE_WINDOW_HOURS = 48;
const MVP_VOTE_XP = 5;
const MVP_WIN_XP = 25;

type Ctx = { supabase: any; userId: string };

const SessionIdInput = z.object({ session_id: z.string().uuid() });

async function loadSession(supabase: any, sessionId: string) {
  const { data, error } = await supabase
    .from("sessions")
    .select("id,title,status,host_id,mvp_user_id,mvp_resolved_at,mvp_voting_closes_at,end_at")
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

    // The wrap-up can be opened only after the match and only by the host
    // or someone with confirmed attendance. Do not leak the MVP ballot to
    // unrelated signed-in users or allow opening a live match's vote early.
    const endTime = s.end_at ? new Date(s.end_at).getTime() : NaN;
    if (s.status !== "completed" && (!Number.isFinite(endTime) || endTime > Date.now())) {
      return { ok: false as const, error: "session_not_ended" };
    }
    if (s.host_id !== userId && !(await loadVoteRoll(data.session_id)).has(userId)) {
      return { ok: false as const, error: "attendance_required" };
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
    await supabaseAdmin
      .from("sessions")
      .update({ mvp_voting_closes_at: closesAt })
      .eq("id", data.session_id);

    // Notify attended players + host (best-effort). "Attended" = an ACCEPTED
    // proof (T054); review/reject/downgraded proofs are never notified as such.
    try {
      const { notifyUsers } = await import("@/lib/notify.server");
      const roll = await loadVoteRoll(data.session_id);
      const attended = Array.from(roll).filter((id) => id && id !== s.host_id);
      if (attended.length) {
        await notifyUsers({
          userIds: attended,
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
    {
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

    // Ignore caller — opening is open-to-host/participants; userId is just logged.
    void userId;
    return { ok: true, opened: true as const, closes_at: closesAt };
  });

/**
 * Cast one MVP vote. RLS ensures the voter is an attended participant and
 * not voting for themselves. Awards a small one-shot XP (capped per session).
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

    const s = await loadSession(supabase, data.session_id);
    if (s.mvp_resolved_at) return { ok: false as const, error: "voting_closed" };
    if (!s.mvp_voting_closes_at) return { ok: false as const, error: "voting_not_open" };
    if (new Date(s.mvp_voting_closes_at).getTime() < Date.now()) return { ok: false as const, error: "voting_expired" };
    const voteRoll = await loadVoteRoll(data.session_id);
    if (!voteRoll.has(userId) || !voteRoll.has(data.nominee_user_id)) {
      return { ok: false as const, error: "attendance_required" };
    }

    // Upsert vote (one per voter per scope).
    const { error } = await supabase.from("session_mvp_votes").upsert(
      {
        session_id: data.session_id,
        game_number: data.game_number ?? null,
        voter_user_id: userId,
        nominee_user_id: data.nominee_user_id,
      },
      { onConflict: "session_id,game_number,voter_user_id" },
    );
    if (error) return { ok: false as const, error: error.message };

    // Award engagement XP (capped once per session via xp_events idempotency).
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { logXpAwardFailure } = await import("@/lib/xp-logger.server");
      const { invalidateReputationCache } = await import("@/lib/reputation-compute.server");
      const { error: xpErr } = await supabaseAdmin.rpc("award_xp", {
        _user_id: userId,
        _amount: MVP_VOTE_XP,
        _reason: "mvp_award",
        _ref_type: "session",
        _ref_id: data.session_id,
        _meta: { session_id: data.session_id },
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

    const { data: votes } = await supabase
      .from("session_mvp_votes")
      .select("voter_user_id,nominee_user_id,game_number")
      .eq("session_id", data.session_id)
      .is("game_number", null);

    const tally = new Map<string, number>();
    let myVote: string | null = null;
    for (const v of (votes ?? []) as any[]) {
      tally.set(v.nominee_user_id, (tally.get(v.nominee_user_id) ?? 0) + 1);
      if (v.voter_user_id === userId) myVote = v.nominee_user_id;
    }

    // Eligible nominees + voters = users with an ACCEPTED proof (T054).
    // review/reject and anomaly-downgraded proofs are never eligible.
    // Phase C fix: the roll is read with the service client (RLS hid other
    // players) and includes host-marked / pre-proof attendees.
    const attended = Array.from(await loadVoteRoll(data.session_id));

    const mayReadRoster = s.host_id === userId || attended.includes(userId);
    const profileIds = mayReadRoster
      ? Array.from(new Set<string>([...attended, ...tally.keys(), ...(s.mvp_user_id ? [s.mvp_user_id] : [])]))
      : [];
    let pmap = new Map<string, any>();
    if (profileIds.length) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id,display_name,avatar_url,display_tier")
        .in("id", profileIds);
      pmap = new Map(((profs ?? []) as any[]).map((p) => [p.id, p]));
    }

    const tallyArr = Array.from(tally.entries())
      .map(([uid, count]) => ({
        user_id: uid,
        count,
        display_name: pmap.get(uid)?.display_name ?? "Player",
        avatar_url: pmap.get(uid)?.avatar_url ?? null,
        tier: pmap.get(uid)?.display_tier ?? null,
      }))
      .sort((a, b) => b.count - a.count);

    const eligibleNominees = (mayReadRoster ? attended : [])
      .filter((id) => id !== userId)
      .map((id) => ({
        user_id: id,
        display_name: pmap.get(id)?.display_name ?? "Player",
        avatar_url: pmap.get(id)?.avatar_url ?? null,
        tier: pmap.get(id)?.display_tier ?? null,
      }));

    const iAmAttended = attended.includes(userId);
    const closesAt = s.mvp_voting_closes_at as string | null;
    const isOpen = !s.mvp_resolved_at && !!closesAt && new Date(closesAt).getTime() > Date.now();

    return {
      session_id: data.session_id,
      status: s.status as string,
      host_id: s.host_id as string,
      is_host: s.host_id === userId,
      voting_open: isOpen,
      can_open_voting: !s.mvp_resolved_at && !closesAt && !!s.end_at &&
        Date.now() < new Date(s.end_at).getTime() + VOTE_WINDOW_HOURS * 3600_000,
      voting_closes_at: closesAt,
      resolved: !!s.mvp_resolved_at,
      resolved_at: (s.mvp_resolved_at as string | null) ?? null,
      mvp_user_id: mayReadRoster ? ((s.mvp_user_id as string | null) ?? null) : null,
      mvp_profile: mayReadRoster && s.mvp_user_id
        ? {
            user_id: s.mvp_user_id,
            display_name: pmap.get(s.mvp_user_id)?.display_name ?? "Player",
            avatar_url: pmap.get(s.mvp_user_id)?.avatar_url ?? null,
            tier: pmap.get(s.mvp_user_id)?.display_tier ?? null,
          }
        : null,
      my_vote: mayReadRoster ? myVote : null,
      i_am_attended: iAmAttended,
      tally: mayReadRoster ? tallyArr : [],
      eligible_nominees: eligibleNominees,
      total_votes: mayReadRoster ? (votes?.length ?? 0) : 0,
    };
  });

/**
 * Resolve session MVP. Host may pass a direct pick. Otherwise: highest tally
 * wins; tie → host tiebreak unless this is the auto-close pass (then pick
 * earliest-attended). Zero votes + no pick → resolve with NULL MVP (session
 * still completes — graceful).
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
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as Ctx;
    return _resolveSessionMvpInternal(supabase, {
      session_id: data.session_id,
      mvp_user_id: data.mvp_user_id ?? null,
      auto_close: false,
      caller_user_id: userId,
    });
  });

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

  const isHost = Boolean(args.caller_user_id && args.caller_user_id === s.host_id);
  // Only the server-side cron may use auto_close; authenticated callers are
  // never allowed to impersonate it or choose a winner for another host.
  if (!args.auto_close && !isHost) return { ok: false as const, error: "host_only" };
  if (args.auto_close && args.caller_user_id) return { ok: false as const, error: "host_only" };
  let winner: string | null = args.mvp_user_id ?? null;
  if (winner && !(await loadVoteRoll(args.session_id)).has(winner)) {
    return { ok: false as const, error: "invalid_nominee" };
  }

  // Host pick wins immediately. Otherwise, count votes.
  if (!winner) {
    const { data: votes } = await supabase
      .from("session_mvp_votes")
      .select("nominee_user_id,created_at")
      .eq("session_id", args.session_id)
      .is("game_number", null);

    const counts = new Map<string, number>();
    const firstSeen = new Map<string, number>();
    for (const v of (votes ?? []) as any[]) {
      counts.set(v.nominee_user_id, (counts.get(v.nominee_user_id) ?? 0) + 1);
      const t = new Date(v.created_at).getTime();
      if (!firstSeen.has(v.nominee_user_id)) firstSeen.set(v.nominee_user_id, t);
    }

    if (counts.size > 0) {
      let max = 0;
      for (const n of counts.values()) if (n > max) max = n;
      const tied = Array.from(counts.entries())
        .filter(([, n]) => n === max)
        .map(([uid]) => uid);
      if (tied.length === 1) {
        winner = tied[0];
      } else if (isHost) {
        // Host called resolve without a pick on a tied vote — return tie-break ask.
        return {
          ok: false as const,
          tie: true,
          tied_user_ids: tied,
          counts: Object.fromEntries(counts),
        };
      } else {
        // Auto-close / non-host: earliest-voted nominee among tied wins.
        tied.sort((a, b) => (firstSeen.get(a) ?? 0) - (firstSeen.get(b) ?? 0));
        winner = tied[0];
      }
    }
    // counts.size === 0 → winner stays null (graceful "no MVP")
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  // Attendance credit for the winner must come from an ACCEPTED proof (T054).
  const accepted = await loadAcceptedAttendance(supabaseAdmin, args.session_id);

  await supabaseAdmin
    .from("sessions")
    .update({
      mvp_user_id: winner,
      mvp_resolved_at: new Date().toISOString(),
    })
    .eq("id", args.session_id);

  if (winner) {
    // ONE source of truth: write into session_mvp_awards so profile + mvp
    // leaderboard already pick it up.
    try {
      await supabaseAdmin.from("session_mvp_awards").insert({
        session_id: args.session_id,
        user_id: winner,
        awarded_by: args.caller_user_id ?? s.host_id ?? winner,
        category: "mvp",
      } as any);
    } catch {
      /* unique conflict ok */
    }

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
          _ref_type: "session",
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

    // Notify winner + participants.
    try {
      const { notifyUsers } = await import("@/lib/notify.server");
      const { data: parts } = await supabase
        .from("session_participants")
        .select("user_id")
        .eq("session_id", args.session_id);
      const ids = ((parts ?? []) as any[]).map((p) => p.user_id).filter(Boolean);
      await notifyUsers({
        userIds: [winner],
        category: "achievements",
        title: "👑 You were voted MVP!",
        body: `Players voted you MVP at ${s.title ?? "the session"}.`,
        url: `/sessions/${args.session_id}`,
        dedupeKey: `mvp_won:${args.session_id}:${winner}`,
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
    resolved_at: new Date().toISOString(),
  };
}
