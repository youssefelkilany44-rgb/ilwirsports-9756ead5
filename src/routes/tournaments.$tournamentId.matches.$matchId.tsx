import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { matchWhenText } from "@/lib/tournament-schedule";
import { ArrowLeft, Loader2, Minus, Plus, Trophy, Check, ShieldAlert, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import {
  updateMatchScore,
  castMvpVote,
  submitTournamentMatchDispute,
  resolveTournamentMatchDispute,
} from "@/lib/tournaments.functions";
import { useUserId } from "@/hooks/use-user-id";
import { BackButton } from "@/components/navigation/BackButton";

export const Route = createFileRoute("/tournaments/$tournamentId/matches/$matchId")({
  head: () => ({ meta: [{ title: "Match — ILWIR" }] }),
  component: MatchPage,
});

function MatchPage() {
  const { tournamentId, matchId } = Route.useParams();
  const qc = useQueryClient();
  const uid = useUserId() ?? null;
  const updateScore = useServerFn(updateMatchScore);
  const vote = useServerFn(castMvpVote);
  const submitDispute = useServerFn(submitTournamentMatchDispute);
  const resolveDispute = useServerFn(resolveTournamentMatchDispute);

  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeNote, setDisputeNote] = useState("");
  const [resolvedHome, setResolvedHome] = useState(0);
  const [resolvedAway, setResolvedAway] = useState(0);
  const [resolutionNote, setResolutionNote] = useState("");
  const [busyDispute, setBusyDispute] = useState(false);

  const { data: isAdmin } = useQuery({
    queryKey: ["is-admin", uid],
    queryFn: async () => {
      if (!uid) return false;
      const { data } = await supabase.rpc("has_role", { _user_id: uid, _role: "admin" });
      return !!data;
    },
  });

  const { data: tournament } = useQuery({
    queryKey: ["t", tournamentId],
    queryFn: async () => {
      const { data } = await supabase
        .from("tournaments")
        .select("created_by, club_id")
        .eq("id", tournamentId)
        .single();
      return data;
    },
  });

  const { data: match } = useQuery({
    queryKey: ["match", matchId],
    queryFn: async () => {
      const { data } = await (supabase.from("tournament_matches") as any)
        .select(
          "id, tournament_id, round, home_team_id, away_team_id, home_score, away_score, completed_at, scheduled_at, mvp_user_id, home_club, away_club, dispute_status, dispute_note, resolution_note",
        )
        .eq("id", matchId)
        .single();
      return data;
    },
  });

  const { data: teams } = useQuery({
    queryKey: ["t-teams-min", tournamentId],
    queryFn: async () => {
      const { data } = await supabase
        .from("tournament_teams")
        .select("id, name, captain_id, club_id")
        .eq("tournament_id", tournamentId);
      return data ?? [];
    },
  });

  const { data: votes } = useQuery({
    queryKey: ["mvp-votes", matchId],
    queryFn: async () => {
      const { data } = await supabase
        .from("tournament_mvp_votes")
        .select("candidate_user_id, voter_id")
        .eq("match_id", matchId);
      return data ?? [];
    },
  });

  // realtime
  useEffect(() => {
    const ch = supabase
      .channel(`match-${matchId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tournament_matches", filter: `id=eq.${matchId}` },
        () => qc.invalidateQueries({ queryKey: ["match", matchId] }),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "tournament_mvp_votes",
          filter: `match_id=eq.${matchId}`,
        },
        () => qc.invalidateQueries({ queryKey: ["mvp-votes", matchId] }),
      );
    safeSubscribe(ch);
    return () => {
      safeRemoveChannel(ch);
    };
  }, [matchId, qc]);

  const isHost = uid && tournament?.created_by === uid;
  const homeTeam = teams?.find((t) => t.id === match?.home_team_id);
  const awayTeam = teams?.find((t) => t.id === match?.away_team_id);
  const candidates = [homeTeam, awayTeam].filter(Boolean) as {
    id: string;
    name: string;
    captain_id: string;
  }[];

  const myVote = votes?.find((v) => v.voter_id === uid)?.candidate_user_id ?? null;
  const tally = new Map<string, number>();
  for (const v of votes ?? []) {
    tally.set(v.candidate_user_id, (tally.get(v.candidate_user_id) ?? 0) + 1);
  }

  async function bump(side: "home" | "away", delta: number) {
    if (!match) return;
    const next = {
      home_score: (match.home_score ?? 0) + (side === "home" ? delta : 0),
      away_score: (match.away_score ?? 0) + (side === "away" ? delta : 0),
      completed: !!match.completed_at,
    };
    if (next.home_score < 0 || next.away_score < 0) return;
    try {
      await updateScore({ data: { match_id: matchId, ...next } });
      qc.invalidateQueries({ queryKey: ["match", matchId] });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function finalize() {
    if (!match) return;
    try {
      await updateScore({
        data: {
          match_id: matchId,
          home_score: match.home_score ?? 0,
          away_score: match.away_score ?? 0,
          completed: true,
        },
      });
      toast.success("Match finalized");
      qc.invalidateQueries({ queryKey: ["match", matchId] });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  if (!match) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }

  const done = !!match.completed_at;

  return (
    <div className="min-h-screen pb-24">
      <div className="px-4 pt-6 flex items-center gap-3">
        <BackButton fallbackTo="/compete" />
        <div className="min-w-0">
          <h1 className="text-xl font-semibold">Round {match.round}</h1>
          {/* The kick-off. The page named the round and the two teams and never
              once said when the match was -- the organizer's time lived only on
              a private session nobody in the bracket could read. */}
          {!done ? (
            <p className="mt-0.5 text-xs text-muted-foreground">
              {matchWhenText(match, new Date())}
            </p>
          ) : null}
        </div>
        {done && (
          <span className="ml-auto text-[10px] uppercase tracking-wider px-2 py-1 rounded-full bg-primary/10 text-primary">
            Final
          </span>
        )}
      </div>

      <div className="px-4 mt-8">
        <div className="rounded-2xl border border-border bg-card/60 p-6">
          <ScoreRow
            name={homeTeam?.name ?? "TBD"}
            score={match.home_score ?? 0}
            canEdit={!!isHost && !done && !!homeTeam}
            onPlus={() => bump("home", 1)}
            onMinus={() => bump("home", -1)}
          />
          <div className="my-3 text-center text-xs uppercase tracking-widest text-muted-foreground">
            vs
          </div>
          <ScoreRow
            name={awayTeam?.name ?? "TBD"}
            score={match.away_score ?? 0}
            canEdit={!!isHost && !done && !!awayTeam}
            onPlus={() => bump("away", 1)}
            onMinus={() => bump("away", -1)}
          />
        </div>

        {isHost && !done && homeTeam && awayTeam && (
          <button
            onClick={finalize}
            className="mt-4 w-full rounded-xl bg-primary text-primary-foreground py-3 font-semibold inline-flex items-center justify-center gap-2"
          >
            <Check className="size-4" /> Finalize match
          </button>
        )}

        {done && candidates.length > 0 && (
          <div className="mt-8 space-y-3">
            <div className="text-xs uppercase tracking-wider text-muted-foreground inline-flex items-center gap-2">
              <Trophy className="size-4 text-primary" /> MVP voting
            </div>
            {candidates.map((c) => {
              const count = tally.get(c.captain_id) ?? 0;
              const isMine = myVote === c.captain_id;
              return (
                <button
                  key={c.id}
                  disabled={!!myVote || !uid}
                  onClick={async () => {
                    try {
                      await vote({
                        data: { match_id: matchId, candidate_user_id: c.captain_id },
                      });
                      qc.invalidateQueries({ queryKey: ["mvp-votes", matchId] });
                    } catch (e) {
                      toast.error((e as Error).message);
                    }
                  }}
                  className={`w-full rounded-xl border p-3 flex items-center justify-between transition ${
                    isMine
                      ? "border-primary bg-primary/10"
                      : "border-border bg-card/60 hover:border-primary/40"
                  } disabled:opacity-60`}
                >
                  <span className="text-sm font-medium">{c.name} (Captain)</span>
                  <span className="tabular-nums text-sm text-muted-foreground">
                    {count} {count === 1 ? "vote" : "votes"}
                  </span>
                </button>
              );
            })}
            {match.mvp_user_id && (
              <p className="text-xs text-muted-foreground text-center mt-2">
                Current MVP: leading captain
              </p>
            )}
          </div>
        )}

        {/* Dispute status and action surface */}
        {done && (
          <div className="mt-8 rounded-2xl border border-border bg-card/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1.5 font-semibold">
                <ShieldAlert className="size-4 text-amber-500" />
                Score Dispute
              </div>
              {(match as any).dispute_status === "open" && (
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-500">
                  Under staff review
                </span>
              )}
              {(match as any).dispute_status === "resolved" && (
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-500">
                  Dispute resolved
                </span>
              )}
            </div>

            {(match as any).dispute_status === "open" && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                <p className="font-semibold">Competitor dispute is currently open:</p>
                <p className="mt-1 text-mist">{(match as any).dispute_note ?? "No details provided."}</p>
              </div>
            )}

            {(match as any).dispute_status === "resolved" && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                <p className="font-semibold">Dispute resolved with official final decision:</p>
                <p className="mt-1 text-mist">{(match as any).resolution_note ?? "Score verified by staff."}</p>
              </div>
            )}

            {(match as any).dispute_status === "none" && !disputeOpen && (
              <button
                onClick={() => setDisputeOpen(true)}
                className="text-xs text-amber-500 hover:underline inline-flex items-center gap-1"
              >
                <AlertCircle className="size-3.5" /> Dispute match score
              </button>
            )}

            {disputeOpen && (match as any).dispute_status === "none" && (
              <div className="space-y-2 pt-2 border-t border-border">
                <p className="text-xs text-muted-foreground">Describe the scoring error or discrepancy:</p>
                <textarea
                  value={disputeNote}
                  onChange={(e) => setDisputeNote(e.target.value)}
                  placeholder="Reason for dispute (minimum 3 characters)..."
                  rows={2}
                  className="w-full rounded-xl border border-border bg-background p-2 text-xs"
                />
                <div className="flex gap-2">
                  <button
                    disabled={busyDispute || disputeNote.trim().length < 3}
                    onClick={async () => {
                      setBusyDispute(true);
                      try {
                        await submitDispute({
                          data: { match_id: matchId, dispute_note: disputeNote.trim() },
                        });
                        toast.success("Dispute submitted for staff review");
                        setDisputeOpen(false);
                        qc.invalidateQueries({ queryKey: ["match", matchId] });
                      } catch (e) {
                        toast.error((e as Error).message);
                      } finally {
                        setBusyDispute(false);
                      }
                    }}
                    className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-semibold text-black disabled:opacity-50"
                  >
                    Submit dispute
                  </button>
                  <button
                    onClick={() => setDisputeOpen(false)}
                    className="rounded-lg border border-border px-3 py-1 text-xs"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Staff resolution boundary */}
            {((isAdmin ?? false) || isHost) && (match as any).dispute_status === "open" && (
              <div className="pt-3 border-t border-border space-y-2">
                <p className="text-xs font-semibold">Staff Resolution Decision</p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] text-muted-foreground">Official Home Score</label>
                    <input
                      type="number"
                      min={0}
                      value={resolvedHome}
                      onChange={(e) => setResolvedHome(parseInt(e.target.value) || 0)}
                      className="w-full rounded-lg border border-border bg-background p-1 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-muted-foreground">Official Away Score</label>
                    <input
                      type="number"
                      min={0}
                      value={resolvedAway}
                      onChange={(e) => setResolvedAway(parseInt(e.target.value) || 0)}
                      className="w-full rounded-lg border border-border bg-background p-1 text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[11px] text-muted-foreground">Resolution Note / Findings</label>
                  <textarea
                    value={resolutionNote}
                    onChange={(e) => setResolutionNote(e.target.value)}
                    placeholder="Document staff decision rationale..."
                    rows={2}
                    className="w-full rounded-lg border border-border bg-background p-1.5 text-xs"
                  />
                </div>
                <button
                  disabled={busyDispute || resolutionNote.trim().length < 3}
                  onClick={async () => {
                    setBusyDispute(true);
                    try {
                      await resolveDispute({
                        data: {
                          match_id: matchId,
                          home_score: resolvedHome,
                          away_score: resolvedAway,
                          resolution_note: resolutionNote.trim(),
                        },
                      });
                      toast.success("Dispute resolved with audit record");
                      qc.invalidateQueries({ queryKey: ["match", matchId] });
                    } catch (e) {
                      toast.error((e as Error).message);
                    } finally {
                      setBusyDispute(false);
                    }
                  }}
                  className="w-full rounded-xl bg-primary py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                >
                  Confirm official resolution
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ScoreRow({
  name,
  score,
  canEdit,
  onPlus,
  onMinus,
}: {
  name: string;
  score: number;
  canEdit: boolean;
  onPlus: () => void;
  onMinus: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="text-base font-medium truncate">{name}</div>
      <div className="flex items-center gap-2">
        {canEdit && (
          <button
            onClick={onMinus}
            aria-label="Decrease score"
            className="size-8 rounded-full border border-border inline-flex items-center justify-center"
          >
            <Minus className="size-3.5" aria-hidden />
          </button>
        )}
        <div className="text-3xl font-bold tabular-nums w-10 text-center">{score}</div>
        {canEdit && (
          <button
            onClick={onPlus}
            aria-label="Increase score"
            className="size-8 rounded-full bg-primary text-primary-foreground inline-flex items-center justify-center"
          >
            <Plus className="size-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
