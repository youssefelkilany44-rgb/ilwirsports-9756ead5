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
import { Crown, Trophy, Vote, Clock, Check, Loader2 } from "lucide-react";
import {
  getMvpVoteState,
  castMvpVote,
  openSessionWrapup,
  resolveSessionMvp,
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
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const ms = Math.max(0, new Date(closesAt).getTime() - now);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return <span>{h > 0 ? `${h}h ${m}m` : `${m}m`}</span>;
}

function Avatar({ url, name, size = 56 }: { url: string | null; name: string; size?: number }) {
  return url ? (
    <img
      src={url}
      alt={name}
      width={size}
      height={size}
      className="rounded-full object-cover border border-border/60"
      style={{ width: size, height: size }}
    />
  ) : (
    <div
      aria-hidden
      className="rounded-full bg-muted text-foreground/70 grid place-items-center font-semibold border border-border/60"
      style={{ width: size, height: size }}
    >
      {(name?.[0] ?? "P").toUpperCase()}
    </div>
  );
}

function SessionWrapupCardInner({ sessionId, status }: Props) {
  const qc = useQueryClient();
  const motion = useMotionPreference();
  const reduced = motion.reduced;

  const getState = useServerFn(getMvpVoteState);
  const cast = useServerFn(castMvpVote);
  const open = useServerFn(openSessionWrapup);
  const resolve = useServerFn(resolveSessionMvp);

  const qKey = ["mvp-vote-state", sessionId];
  const { data, isLoading } = useQuery({
    queryKey: qKey,
    queryFn: () => getState({ data: { session_id: sessionId } }),
    enabled: status === "completed",
    staleTime: 10_000,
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

  const resolveMut = useMutation({
    mutationFn: (mvp_user_id: string | null) =>
      resolve({ data: { session_id: sessionId, mvp_user_id } }),
    onSuccess: (r) => {
      if (r && "ok" in r && r.ok) {
        toast.success("MVP resolved 🏆");
        qc.invalidateQueries({ queryKey: qKey });
      } else if (r && "tie" in r && r.tie) {
        toast.message("Tie — pick a winner from the tied players.");
      } else {
        toast.error("Could not resolve MVP");
      }
    },
    onError: (e: Error) => toast.error(e.message),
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
            No MVP was chosen this time — that's okay. Attendance is saved and the session is
            wrapped.
          </p>
        </div>
      );
    }
    return (
      <div
        className={`mt-4 rounded-2xl border border-amber-400/40 bg-gradient-to-br from-amber-500/10 to-amber-300/5 p-5 ${ringClass}`}
      >
        <div className="flex items-center gap-3">
          <div className="relative">
            <Avatar
              url={data.mvp_profile.avatar_url}
              name={data.mvp_profile.display_name}
              size={64}
            />
            <Crown className="absolute -top-2 -right-2 h-6 w-6 text-amber-400 drop-shadow" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-[0.28em] text-amber-300">
              Session MVP
            </div>
            <div className="truncate text-xl font-semibold text-foreground">
              {data.mvp_profile.display_name}
            </div>
            <div className="text-xs text-mist flex items-center gap-1.5 mt-0.5">
              <DiamondIcon className="h-3 w-3" /> Voted by the players
            </div>
          </div>
        </div>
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
          Joined non-host players can vote once for a joined teammate within 48 hours of the match ending. Guests and unjoined members cannot vote. No QR scan is needed to vote.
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
            <span className="text-[11px] text-mist inline-flex items-center gap-1">
              <Clock className="h-3 w-3" />
              <Countdown closesAt={data.voting_closes_at} />
            </span>
          ) : null}
        </div>

        {eligible ? (
          <>
            <p className="mt-1 text-xs text-mist">
              Honour a joined player. One vote per account — QR scanning is not required.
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
                    className="group flex flex-col items-center gap-1.5 rounded-xl border border-border/60 bg-background/40 p-2 hover:border-amber-400/60 hover:bg-amber-400/5 transition-colors disabled:opacity-50"
                  >
                    <Avatar url={n.avatar_url} name={n.display_name} size={48} />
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
          <p className="mt-1 text-xs text-mist">Only non-host players who joined this session can vote. If you missed out, join an ILWIR SPORTS session next time. Reviews and attendance confirmation are separate.</p>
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
              return (
                <div key={t.user_id} className="flex items-center gap-2">
                  <span className="w-4 text-xs text-mist tabular-nums">{i + 1}</span>
                  <Avatar url={t.avatar_url} name={t.display_name} size={28} />
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-baseline gap-2">
                      <span className="truncate text-sm text-foreground">{t.display_name}</span>
                      <span className="text-xs text-mist tabular-nums">{t.count}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full bg-amber-400"
                        style={{
                          width: `${pct}%`,
                          transition: reduced ? undefined : "width 240ms ease-out",
                        }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Host controls */}
      {data.is_host && (
        <div className="rounded-2xl border border-border/60 bg-card/40 p-4">
          <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-pearl">
            Host wrap-up
          </div>
          <p className="mt-1 text-xs text-mist">
            Let players vote (48h), pick the MVP directly, or resolve now using the current tally.
            No scores entered? That's fine — attendance still counts.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => resolveMut.mutate(null)}
              disabled={resolveMut.isPending}
              className="inline-flex items-center gap-2 rounded-xl border border-border/60 bg-background/60 px-3 py-2 text-xs font-semibold text-foreground hover:border-amber-400/60 disabled:opacity-60"
            >
              {resolveMut.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trophy className="h-3.5 w-3.5" />
              )}
              Resolve now (use tally)
            </button>
            <button
              type="button"
              onClick={() => resolveMut.mutate(null)}
              disabled={resolveMut.isPending || (data.tally?.length ?? 0) > 0}
              className="inline-flex items-center gap-2 rounded-xl border border-border/60 bg-background/40 px-3 py-2 text-xs font-semibold text-foreground/80 hover:border-amber-400/60 disabled:opacity-50"
              title="Close with no MVP — attendance still counts"
            >
              Close without MVP
            </button>
          </div>
          {data.tally.length > 0 && (
            <div className="mt-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-mist mb-2">
                Pick directly
              </div>
              <div className="flex flex-wrap gap-2">
                {data.tally.slice(0, 6).map((t) => (
                  <button
                    key={t.user_id}
                    type="button"
                    onClick={() => resolveMut.mutate(t.user_id)}
                    disabled={resolveMut.isPending}
                    className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-background/60 pl-1 pr-3 py-1 text-xs hover:border-amber-400/60"
                  >
                    <Avatar url={t.avatar_url} name={t.display_name} size={22} />
                    {t.display_name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export const SessionWrapupCard = memo(SessionWrapupCardInner);
export default SessionWrapupCard;
