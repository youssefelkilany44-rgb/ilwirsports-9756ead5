/**
 * Player of the match, voted by the players who were there.
 *
 * Tournaments have had `tournament_mvp_votes` since 20260510152021. A league
 * season had no player of the match at all. Only people named in the fixture's
 * squad can vote, and only people named in it can be voted for — the database
 * enforces both, and refuses a vote for yourself.
 *
 * A tie has no winner. Announcing one of two equal names would be inventing a
 * result, so the card says the vote is level and leaves it there.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Crown, Loader2, Star } from "lucide-react";
import { toast } from "sonner";
import {
  castLeagueMvpVote,
  clearLeagueMvpVote,
  getFixtureMvp,
  type MvpCandidate,
} from "@/lib/league-sheet-confirm.functions";
import { mvpTurnoutLabel, mvpWinner } from "@/lib/league-sheet";

export function MvpVote({
  fixtureId,
  homeTeamId,
  homeName,
  awayName,
  myUserId,
}: {
  fixtureId: string;
  homeTeamId: string;
  homeName: string;
  awayName: string;
  myUserId?: string | null;
}) {
  const qc = useQueryClient();
  const getFn = useServerFn(getFixtureMvp);
  const castFn = useServerFn(castLeagueMvpVote);
  const clearFn = useServerFn(clearLeagueMvpVote);

  const mvp = useQuery({
    queryKey: ["league-mvp", fixtureId],
    queryFn: () => getFn({ data: { fixture_id: fixtureId } }),
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["league-mvp", fixtureId] });

  const vote = useMutation({
    mutationFn: (candidateId: string) =>
      castFn({ data: { fixture_id: fixtureId, candidate_user_id: candidateId } }),
    onSuccess: () => {
      invalidate();
      toast.success("Vote counted");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not count that vote"),
  });

  const clear = useMutation({
    mutationFn: () => clearFn({ data: { fixture_id: fixtureId } }),
    onSuccess: () => {
      invalidate();
      toast.success("Vote withdrawn");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not withdraw the vote"),
  });

  if (mvp.isLoading) {
    return (
      <div className="grid place-items-center rounded-2xl border border-border bg-card/40 py-8">
        <Loader2 className="size-5 animate-spin text-mist" />
      </div>
    );
  }

  const data = mvp.data;
  if (!data) return null;

  if (!data.open) {
    return (
      <div className="rounded-2xl border border-border bg-card/40 p-4 text-center text-sm text-mist">
        Player of the match opens once the result is in.
      </div>
    );
  }
  if (data.candidates.length === 0) {
    return (
      <div className="rounded-2xl border border-border bg-card/40 p-4 text-center text-sm text-mist">
        Nobody was named for this match, so there is nobody to vote for. Squads are set in Team HQ.
      </div>
    );
  }

  const winner = mvpWinner(data.standing);
  const winnerName =
    data.candidates.find((c: MvpCandidate) => c.userId === winner?.userId)?.displayName ??
    "Player";
  const level = data.totalVotes > 0 && !winner;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-mist">
          <Star className="size-3.5" /> Player of the match
        </h3>
        <span className="font-mono text-[11px] text-mist">
          {mvpTurnoutLabel(data.totalVotes, data.candidates.length)}
        </span>
      </div>

      {winner && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-gold/40 bg-gold/10 px-4 py-3">
          <Crown className="size-4 shrink-0 text-gold" />
          <span className="min-w-0 flex-1 truncate text-sm text-pearl">{winnerName}</span>
          <span className="shrink-0 font-mono text-[13px] tabular-nums text-gold">
            {winner.votes}
          </span>
        </div>
      )}
      {level && (
        <p className="rounded-2xl border border-border bg-card/40 px-4 py-3 text-[13px] text-mist">
          The vote is level — no player of the match yet.
        </p>
      )}

      <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border">
        {data.candidates.map((c: MvpCandidate) => {
          const mine = data.myVote === c.userId;
          // The database refuses a self-vote; the button should not offer one.
          const isMe = !!myUserId && c.userId === myUserId;
          return (
            <li key={c.userId} className="flex items-center gap-3 bg-card/60 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-pearl">{c.displayName ?? "Player"}</p>
                <p className="truncate font-mono text-[10px] uppercase tracking-[0.14em] text-mist">
                  {c.teamId === homeTeamId ? homeName : awayName}
                </p>
              </div>
              <span className="w-7 shrink-0 text-right font-mono text-[13px] tabular-nums text-mist">
                {c.votes}
              </span>
              {data.iAmEligible && (
                <button
                  type="button"
                  title={isMe ? "You cannot vote for yourself" : undefined}
                  disabled={vote.isPending || clear.isPending || isMe}
                  onClick={() => (mine ? clear.mutate() : vote.mutate(c.userId))}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] disabled:opacity-50 ${
                    mine
                      ? "border-gold/45 bg-gold/10 text-gold"
                      : "border-border text-mist"
                  }`}
                >
                  {isMe ? "You" : mine ? "Your vote" : "Vote"}
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {!data.iAmEligible && (
        <p className="text-center text-[12px] text-mist">
          Only players named for this match can vote in it.
        </p>
      )}
    </div>
  );
}
