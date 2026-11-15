/**
 * Post-session wrap-up + MVP voting card.
 *
 * Renders three states:
 *  1. Voting open + I'm attended + haven't voted → vote grid.
 *  2. Voted / voting closing → live tally + countdown.
 *  3. Resolved → MVP celebration reveal.
 *
 * Also exposes host controls (pick directly / let players vote / resolve now).
 * Reduced-motion safe; uses semantic tokens.
 */
import { memo, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Crown, Trophy, Vote, Clock, Check, Loader2, Medal } from "lucide-react";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import {
  getMvpVoteState,
  castMvpVote,
  openSessionWrapup,
} from "@/lib/session-wrapup.functions";
import { supabase } from "@/integrations/supabase/client";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

type Props = {
  sessionId: string;
  status: string;
};

function Countdown({ closesAt }: { closesAt: string }) {
  const [now, setNow] = useState(() => Date.now());
  const remainingMs = new Date(closesAt).getTime() - now;
  const tickFast = remainingMs > 0 && remainingMs <= 10 * 60_000;
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), tickFast ? 1_000 : 30_000);
    return () => clearInterval(t);
  }, [closesAt, tickFast]);
  const ms = Math.max(0, remainingMs);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return <time dateTime={closesAt} role="timer" aria-live="off">{ms <= 0 ? "Voting closed" : h > 0 ? `${h}h ${m}m` : `${m}m ${s}s`}</time>;
}

function Avatar({ url, name, tier, size = 56 }: { url: string | null; name: string; tier?: string | null; size?: number }) {
  // Never open a private profile via the MVP roster. The server already masks
  // private names, avatars and tiers for people outside this session.
  return <AvatarTier userId={null} avatarUrl={url} displayName={name} tier={asDisplayTier(tier)} size={size} noOpen />;
}

function SessionWrapupCardInner({ sessionId, status }: Props) {
  const qc = useQueryClient();
  const motion = useMotionPreference();
  const reduced = motion.reduced;

  const getState = useServerFn(getMvpVoteState);
  const cast = useServerFn(castMvpVote);
  const open = useServerFn(openSessionWrapup);

  const qKey = ["mvp-vote-state", sessionId];
  const { data, isLoading } = useQuery({
    queryKey: qKey,
    queryFn: () => getState({ data: { session_id: sessionId } }),
    enabled: status === "completed",
    staleTime: 10_000,
    refetchInterval: 20_000, // Polling fallback when realtime is unavailable or delayed.
  });

  // Realtime: refetch on any vote insert/delete.
  useEffect(() => {
    if (status !== "completed") return;
    const ch = supabase
      .channel(`mvp-votes-${sessionId}`)
      .on(
        "postgres_changes" as any,
        {
          event: "*",
          schema: "public",
          table: "session_mvp_votes",
          filter: `session_id=eq.${sessionId}`,
        },
        () => qc.invalidateQueries({ queryKey: qKey }),
      )
      .on(
        "postgres_changes" as any,
        {
          event: "UPDATE",
          schema: "public",
          table: "sessions",
          filter: `id=eq.${sessionId}`,
        },
        () => qc.invalidateQueries({ queryKey: qKey }),
      );
    try {
      ch.subscribe();
    } catch {
      /* ignore */
    }
    return () => {
      try {
        void supabase.removeChannel(ch);
      } catch {
        /* ignore */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, status]);

  const voteMut = useMutation({
    mutationFn: (nominee_user_id: string) =>
      cast({ data: { session_id: sessionId, nominee_user_id } }),
    onSuccess: (r) => {
      if (r && "ok" in r && r.ok) {
        toast.success("Vote cast — barakAllāhu fīk");
        qc.invalidateQueries({ queryKey: qKey });
      } else {
        toast.error((r as any)?.error ?? "Could not record vote");
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const openMut = useMutation({
    mutationFn: () => open({ data: { session_id: sessionId } }),
    onSuccess: (result) => {
      if (result && "ok" in result && result.ok) {
        void qc.invalidateQueries({ queryKey: qKey });
      } else {
        toast.error("MVP voting is only available after an eligible session ends.");
      }
    },
  });

  const ringClass = useMemo(
    () =>
      reduced
        ? "ring-2 ring-amber-400"
        : "ring-2 ring-amber-400 shadow-[0_0_40px_rgba(251,191,36,0.45)]",
    [reduced],
  );

  if (status !== "completed") return null;
  if (isLoading || !data) {
    return (
      <div className="mt-4 rounded-2xl border border-border/60 bg-card/60 p-4 flex items-center gap-2 text-sm text-mist">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading wrap-up…
      </div>
    );
  }

  // RESOLVED → celebration
  if (data.resolved) {
    if (!data.mvp_profile) {
      return (
        <div className="mt-4 rounded-2xl border border-border/60 bg-card/60 p-4">
          <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-pearl">
            Session complete
          </div>
          <p className="mt-1 text-sm text-mist">
            No eligible MVP ballots were recorded. The voting window is closed; attendance confirmation is tracked separately.
          </p>
        </div>
      );
    }
    return (
      <div
        data-testid="session-mvp-celebration"
        role="status"
        aria-live="polite"
        className={`mt-4 overflow-hidden rounded-2xl border border-amber-400/40 bg-gradient-to-br from-amber-500/15 via-gold/5 to-background p-5 ${ringClass}`}
      >
        <div className="flex items-center gap-3">
          <div className="relative">
            <Avatar
              url={data.mvp_profile.avatar_url}
              name={data.mvp_profile.display_name}
              tier={data.mvp_profile.tier}
              size={64}
            />
            <Crown className="absolute -top-2 -right-2 h-6 w-6 text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.8)] motion-safe:animate-pulse motion-reduce:animate-none" aria-hidden />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-[0.28em] text-amber-300">
              {data.i_am_mvp ? "🏆 YOU ARE THE SESSION MVP!" : "🏆 SESSION MVP"}
            </div>
            <div className="truncate text-xl font-semibold text-foreground">
              {data.mvp_profile.display_name}
            </div>
            <div className="text-xs text-mist flex items-center gap-1.5 mt-0.5">
              <DiamondIcon className="h-3 w-3" /> Chosen by the host and joined teammates · official result
            </div>
          </div>
        </div>
        {data.tally.length > 0 && (
          <div className="mt-5 border-t border-amber-300/20 pt-4" data-testid="mvp-final-podium">
            <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.2em] text-amber-200">
              Final player vote podium
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {data.tally.slice(0, 3).map((t, index) => (
                <div key={t.user_id} className={`flex items-center gap-2 rounded-xl border p-3 ${index === 0 ? "border-gold/60 bg-gold/10" : "border-border/40 bg-background/30"}`}>
                  {index === 0 ? <Crown className="h-4 w-4 shrink-0 text-amber-300" aria-hidden /> : <Medal className="h-4 w-4 shrink-0 text-mist" aria-hidden />}
                  <Avatar url={t.avatar_url} name={t.display_name} tier={t.tier} size={32} />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-pearl">{t.display_name}</p>
                    <p className="text-[10px] tabular-nums text-mist">{index + 1}{index === 0 ? "st" : index === 1 ? "nd" : "rd"} · {t.count} vote{t.count === 1 ? "" : "s"}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // NOT YET OPEN → host or joined non-host player can open
  if (!data.voting_open && !data.voting_closes_at) {
    return (
      <div className="mt-4 rounded-2xl border border-border/60 bg-card/60 p-4">
        <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-pearl flex items-center gap-1.5">
          <Trophy className="h-3.5 w-3.5" /> Wrap up
        </div>
        <p className="mt-1 text-sm text-mist">
          Hosts and joined non-host players can vote once for a joined teammate, including a playing host, within 48 hours of the match ending. Guests and unjoined members cannot vote. No QR scan is needed to vote.
        </p>
        {data.can_open_voting ? <button
          type="button"
          onClick={() => openMut.mutate()}
          disabled={openMut.isPending}
          className="mt-3 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60"
        >
          {openMut.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Vote className="h-4 w-4" />
          )}
          Open MVP voting
        </button> : <p className="mt-3 text-xs leading-6 text-amber-100">
          {data.can_open_voting ? "Open voting for this match." : "The 48-hour MVP voting window has ended. No new ballot can be opened for this session."}
        </p>}
      </div>
    );
  }

  // OPEN — show vote card if eligible, otherwise tally / teaching state
  const hasVoted = !!data.my_vote;
  const eligible = data.can_vote && !hasVoted;

  return (
    <div className="mt-4 space-y-3">
      <div className="rounded-2xl border border-border/60 bg-card/60 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-pearl flex items-center gap-1.5">
            <Trophy className="h-3.5 w-3.5" /> Vote for tonight's MVP
          </div>
          {data.voting_closes_at ? (
            <span data-testid="mvp-voting-deadline" className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-400/10 px-3 py-1.5 text-xs font-semibold tabular-nums text-amber-200 shadow-[0_0_18px_-10px_rgba(252,211,77,0.7)]">
              <Clock className="h-3.5 w-3.5" aria-hidden /> Closes in <Countdown closesAt={data.voting_closes_at} />
            </span>
          ) : null}
        </div>

        {eligible ? (
          <>
            <p className="mt-1 text-xs text-mist">
              Choose the teammate whose effort deserves recognition. The host and joined players each have one equal vote; no QR scan is needed.
            </p>
            {data.eligible_nominees.length === 0 ? (
              <p className="mt-3 text-sm text-mist">No other joined players are available to nominate.</p>
            ) : (
              <div className="mt-3 grid grid-cols-3 sm:grid-cols-4 gap-2">
                {data.eligible_nominees.map((n) => (
                  <button
                    key={n.user_id}
                    type="button"
                    onClick={() => voteMut.mutate(n.user_id)}
                    disabled={voteMut.isPending}
                    className="group flex min-w-0 flex-col items-center gap-1.5 rounded-xl border border-amber-200/20 bg-gradient-to-b from-amber-500/5 to-background/60 p-2.5 transition-[transform,border-color,box-shadow] duration-300 hover:-translate-y-0.5 hover:border-amber-400/70 hover:shadow-[0_10px_28px_-16px_rgba(251,191,36,0.7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 motion-reduce:transform-none motion-reduce:transition-none disabled:opacity-50"
                    aria-label={`Vote for ${n.display_name} as session MVP`}
                    data-testid="mvp-vote-candidate"
                  >
                    <Avatar url={n.avatar_url} name={n.display_name} tier={n.tier} size={48} />
                    <span className="text-xs text-foreground truncate max-w-full">
                      {n.display_name}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </>
        ) : hasVoted ? (
          <p className="mt-1 text-xs text-mist inline-flex items-center gap-1">
            <Check className="h-3 w-3 text-emerald-400" /> Vote recorded. MVP revealed when voting
            closes.
          </p>
        ) : !data.can_vote ? (
          <p className="mt-1 text-xs text-mist">Only the host and joined non-host players can vote. If you missed out, join an ILWIR SPORTS session next time. Reviews and attendance confirmation are separate.</p>
        ) : null}
      </div>

      {/* Live tally */}
      {data.tally.length > 0 && (
        <div className="rounded-2xl border border-border/60 bg-card/40 p-4">
          <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-pearl">
            Live tally · {data.total_votes} vote{data.total_votes === 1 ? "" : "s"}
          </div>
          <div className="mt-2 space-y-2">
            {data.tally.map((t, i) => {
              const pct = data.total_votes > 0 ? Math.round((t.count / data.total_votes) * 100) : 0;
              const leader = i === 0;
              const topThree = i < 3;
              const rankText = leader ? "Current leader" : i === 1 ? "Second place" : i === 2 ? "Third place" : `Rank ${i + 1}`;
              return (
                <div
                  key={t.user_id}
                  data-testid={`mvp-live-rank-${i + 1}`}
                  className={`flex items-center gap-3 rounded-xl border p-3 transition-[transform,box-shadow] duration-300 motion-reduce:transition-none ${leader
                    ? "border-amber-400/60 bg-gradient-to-r from-amber-500/15 via-gold/5 to-transparent shadow-[0_0_25px_-12px_rgba(251,191,36,0.8)]"
                    : i === 1 ? "border-slate-300/25 bg-slate-300/5"
                    : i === 2 ? "border-orange-500/25 bg-orange-500/5"
                    : "border-border/30 bg-background/20"}`}
                  style={leader && !reduced ? { transform: "perspective(700px) rotateX(-1deg)" } : undefined}
                >
                  <div className="flex w-7 shrink-0 flex-col items-center gap-1">
                    {leader
                      ? <Crown className="h-5 w-5 text-amber-300 motion-safe:animate-pulse motion-reduce:animate-none" aria-hidden />
                      : topThree ? <Medal className={`h-5 w-5 ${i === 1 ? "text-slate-300" : "text-orange-400"}`} aria-hidden />
                      : null}
                    <span className="text-[11px] font-bold tabular-nums text-pearl" aria-label={rankText}>{i + 1}</span>
                  </div>
                  <Avatar url={t.avatar_url} name={t.display_name} tier={t.tier} size={40} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-pearl">{t.display_name}</span>
                      <span className="shrink-0 text-xs font-bold tabular-nums text-gold">{t.count} vote{t.count === 1 ? "" : "s"}</span>
                    </div>
                    {topThree && <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-amber-200/75">{rankText}</span>}
                    <div
                      className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
                      role="progressbar"
                      aria-label={`${t.display_name} vote share`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={pct}
                    >
                      <div
                        className={`h-full origin-left rounded-full ${leader ? "bg-gradient-to-r from-amber-500 via-yellow-300 to-amber-400" : i === 1 ? "bg-slate-300" : i === 2 ? "bg-orange-400" : "bg-emerald-500"}`}
                        style={{ transform: `scaleX(${pct / 100})`, transition: reduced ? undefined : "transform 380ms ease-out" }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Hosts vote alongside joined players; only the system settles the winner. */}
      {data.is_host && (
        <div className="rounded-2xl border border-gold/25 bg-gold/5 p-4" data-testid="host-mvp-voting-policy">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-gold">
            <Trophy className="h-4 w-4" /> Host vote · Same weight
          </div>
          <p className="mt-2 text-xs leading-5 text-mist">
            Your ballot counts once, just like every joined player's. The system crowns the most-voted eligible
            teammate after the 48-hour window. Hosts cannot pick or override the winner.
          </p>
        </div>
      )}
    </div>
  );
}

export const SessionWrapupCard = memo(SessionWrapupCardInner);
export default SessionWrapupCard;
