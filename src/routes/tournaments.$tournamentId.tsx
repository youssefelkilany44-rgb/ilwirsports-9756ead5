import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Trophy, Users, Play, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import {
  registerTeam,
  withdrawTeam,
  generateBracket,
  getLeaderboard,
} from "@/lib/tournaments.functions";
import { cancelTournamentRegistration } from "@/lib/tournament-registrations.functions";
import { ClubCrest } from "@/components/clubs/ClubCrest";
import { tournamentFormatLabel } from "@/lib/competition-format";
import { Bracket } from "@/components/tournaments/Bracket";
import { MvpDrawer } from "@/components/tournaments/MvpDrawer";
import { StandingsTable } from "@/components/tournaments/StandingsTable";
import { LeaderboardList } from "@/components/tournaments/LeaderboardList";
import type { MatchRow } from "@/components/tournaments/MatchCard";
import { CompletionScene } from "@/components/ui/ilwir";
import { useUserId } from "@/hooks/use-user-id";
import { MemberFeeDiscount } from "@/components/membership/MemberFeeDiscount";
import { TournamentOnboardingSheet } from "@/components/tournaments/TournamentOnboardingSheet";
import { BackButton } from "@/components/navigation/BackButton";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Shimmer } from "@/components/ui/Shimmer";

export const Route = createFileRoute("/tournaments/$tournamentId")({
  head: () => ({ meta: [{ title: "Tournament — ILWIR" }] }),
  component: () => (
    <FeatureGate feature="tournaments">
      <TournamentDetail />
    </FeatureGate>
  ),
});

type Tab = "overview" | "teams" | "bracket" | "standings" | "leaderboard";

function TournamentDetail() {
  const { tournamentId } = Route.useParams();
  const qc = useQueryClient();
  const uid = useUserId() ?? null;
  const [tab, setTab] = useState<Tab>("overview");
  const [teamName, setTeamName] = useState("");
  const [busy, setBusy] = useState(false);
  const [registeredName, setRegisteredName] = useState<string | null>(null);

  const reg = useServerFn(registerTeam);
  const withdraw = useServerFn(withdrawTeam);
  const generate = useServerFn(generateBracket);
  const fetchLeaderboard = useServerFn(getLeaderboard);
  const cancelReg = useServerFn(cancelTournamentRegistration);

  const {
    data: tournament,
    isLoading: loadingTournament,
    isError: tournamentError,
    refetch: refetchTournament,
  } = useQuery({
    queryKey: ["t", tournamentId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tournaments")
        .select("*, club:clubs(id, name, logo_url)")
        .eq("id", tournamentId)
        .single();
      if (error) throw error;
      return data;
    },
  });

  const { data: teams } = useQuery({
    queryKey: ["t-teams", tournamentId],
    queryFn: async () => {
      const { data } = await supabase
        .from("tournament_teams")
        .select("id, name, captain_id, club_id, seed")
        .eq("tournament_id", tournamentId)
        .order("seed");
      return data ?? [];
    },
  });

  // Club identity for the bracket badges: one read for every club referenced
  // by a team's club_id. NULL club_id renders as Independent on the node.
  // listing_kind ships in 20260828140000 and is outside the generated types —
  // same cast window as the other community-filter reads.
  const clubIds = [...new Set((teams ?? []).map((t: any) => t.club_id).filter(Boolean))] as string[];
  const { data: clubRows } = useQuery({
    enabled: clubIds.length > 0,
    queryKey: ["t-team-clubs", tournamentId, clubIds],
    queryFn: async () => {
      const { data } = await (supabase.from("clubs") as any)
        .select("id, name, logo_url, listing_kind")
        .in("id", clubIds);
      return (data ?? []) as Array<{ id: string; name: string; logo_url: string | null; listing_kind: string | null }>;
    },
  });
  const teamClubs: Record<string, { id: string; name: string; logo_url: string | null; listing_kind: string | null } | null> = {};
  for (const t of (teams ?? []) as Array<{ id: string; club_id: string | null }>) {
    teamClubs[t.id] = t.club_id
      ? (clubRows ?? []).find((c: any) => c.id === t.club_id) ?? null
      : null;
  }

  const { data: matches } = useQuery({
    queryKey: ["t-matches", tournamentId],
    queryFn: async () => {
      const { data } = await supabase
        .from("tournament_matches")
        .select(
          // scheduled_at: the kick-off. It existed on this table from the first
          // migration and was never projected, so a bracket could not show a
          // player when their own match is.
          "id, tournament_id, round, bracket_slot, home_team_id, away_team_id, home_score, away_score, completed_at, scheduled_at",
        )
        .eq("tournament_id", tournamentId)
        .order("round");
      return (data ?? []) as MatchRow[];
    },
  });

  const { data: leaderboard } = useQuery({
    queryKey: ["t-leaderboard", tournamentId],
    queryFn: async () => {
      const res = await fetchLeaderboard({ data: { tournament_id: tournamentId } });
      return res.mvps;
    },
  });

  // realtime
  useEffect(() => {
    const ch = supabase.channel(`t-${tournamentId}`).on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "tournament_matches",
        filter: `tournament_id=eq.${tournamentId}`,
      },
      () => {
        qc.invalidateQueries({ queryKey: ["t-matches", tournamentId] });
        qc.invalidateQueries({ queryKey: ["t-leaderboard", tournamentId] });
        qc.invalidateQueries({ queryKey: ["t", tournamentId] });
      },
    );
    safeSubscribe(ch);
    return () => {
      safeRemoveChannel(ch);
    };
  }, [tournamentId, qc]);

  const teamNames = Object.fromEntries((teams ?? []).map((t) => [t.id, t.name]));
  const isHost = uid && tournament && tournament.created_by === uid;
  const myTeam = (teams ?? []).find((t) => t.captain_id === uid);

  async function handleRegister() {
    if (!teamName.trim()) return;
    const tn = teamName.trim();
    setBusy(true);
    try {
      await reg({ data: { tournament_id: tournamentId, name: tn } });
      setTeamName("");
      setRegisteredName(tn);
      qc.invalidateQueries({ queryKey: ["t-teams", tournamentId] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerate() {
    // The console only shows this while status is 'open', but a bracket can
    // still hold played matches — a Finals seeded from a season close, or a
    // tournament reopened by staff. Never erase results without asking.
    const playedMatches = (matches ?? []).filter(
      (m: any) => m.completed_at || m.home_score != null,
    ).length;
    if (playedMatches > 0) {
      const ok = window.confirm(
        `${playedMatches} match${playedMatches === 1 ? "" : "es"} already played. ` +
          "Regenerating erases them and restarts the tournament. This cannot be undone. Continue?",
      );
      if (!ok) return;
    }
    setBusy(true);
    try {
      await generate({
        data: { tournament_id: tournamentId, replace_completed: playedMatches > 0 },
      });
      toast.success("Bracket generated");
      qc.invalidateQueries({ queryKey: ["t", tournamentId] });
      qc.invalidateQueries({ queryKey: ["t-matches", tournamentId] });
      setTab(tournament?.format === "round_robin" ? "standings" : "bracket");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (loadingTournament) {
    return (
      <div className="min-h-screen px-5 pt-6 space-y-4">
        <div className="relative h-40 w-full overflow-hidden rounded-3xl border border-border bg-card/60">
          <Shimmer />
        </div>
        <div className="relative h-20 w-full overflow-hidden rounded-2xl border border-border bg-card/60">
          <Shimmer />
        </div>
        <div className="relative h-56 w-full overflow-hidden rounded-2xl border border-border bg-card/60">
          <Shimmer />
        </div>
      </div>
    );
  }
  if (tournamentError) {
    return (
      <div className="min-h-screen pt-6">
        <ErrorState
          title="Couldn't load this tournament"
          description="Check your connection and try again."
          action={
            <button
              onClick={() => refetchTournament()}
              className="inline-flex items-center rounded-full border border-gold/40 bg-gold/10 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-gold"
            >
              Try again
            </button>
          }
        />
      </div>
    );
  }
  if (!tournament) {
    return (
      <div className="min-h-screen pt-6">
        <EmptyState
          icon={Trophy}
          title="Tournament not found"
          description="It may have ended or been removed."
          action={
            <Link
              to="/compete"
              className="inline-flex items-center rounded-full border border-gold/40 bg-gold/10 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-gold"
            >
              Back to compete
            </Link>
          }
        />
      </div>
    );
  }

  const tabs: Tab[] =
    tournament.format === "round_robin"
      ? ["overview", "teams", "standings", "leaderboard"]
      : ["overview", "teams", "bracket", "leaderboard"];

  return (
    <div className="min-h-screen pb-24">
      <TournamentOnboardingSheet />
      <CompletionScene
        open={!!registeredName}
        tone="mixed"
        eyebrow="Team registered"
        title={registeredName ? `${registeredName} is in the bracket.` : ""}
        subtitle="Sharpen your strategy. The first whistle is coming."
        icon={Trophy}
        autoCloseMs={1700}
        onDone={() => setRegisteredName(null)}
      />
      <div className="px-4 pt-6 flex items-center gap-3">
        <BackButton fallbackTo="/compete" />
        <div className="flex-1 min-w-0">
          <h1 className="text-xl font-semibold truncate">{tournament.name}</h1>
          <div className="text-xs text-muted-foreground">
            {tournamentFormatLabel(tournament.format)} ·{" "}
            <span className="uppercase">{tournament.status}</span>
          </div>
          {/* The way back to the host club. Same one-way street the league page
              had: a club lists its tournaments, a tournament named no club. */}
          {(tournament as any).club?.id && (
            <Link
              to="/clubs/$clubId"
              params={{ clubId: (tournament as any).club.id }}
              className="mt-1.5 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-card/60 py-0.5 pl-0.5 pr-2.5 text-[11px] text-mist transition hover:border-gold/40 hover:text-pearl"
            >
              <span className="grid size-5 shrink-0 place-items-center overflow-hidden rounded-full">
                <ClubCrest club={(tournament as any).club} size={20} />
              </span>
              <span className="truncate">
                Hosted by{" "}
                <span className="font-semibold text-pearl">{(tournament as any).club.name}</span>
              </span>
            </Link>
          )}
        </div>
      </div>

      <div className="px-4 mt-4 flex gap-2 overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-full text-sm whitespace-nowrap transition ${
              tab === t
                ? "bg-primary text-primary-foreground"
                : "bg-card border border-border text-muted-foreground"
            }`}
          >
            {t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      <div className="px-4 mt-6">
        {tab === "overview" && (
          <div className="space-y-4">
            {tournament.description && (
              <p className="text-sm text-foreground/90 whitespace-pre-wrap">
                {tournament.description}
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Stat
                icon={<Users className="size-4" />}
                label="Teams"
                value={`${teams?.length ?? 0}/${tournament.max_teams}`}
              />
              <Stat
                icon={<Trophy className="size-4" />}
                label="Fee"
                value={
                  tournament.fee_cents ? `RM ${(tournament.fee_cents / 100).toFixed(2)}` : "Free"
                }
              />
            </div>
            {tournament.fee_cents ? (
              <div className="-mt-2">
                <MemberFeeDiscount feeCents={tournament.fee_cents} />
              </div>
            ) : null}
            {isHost && tournament.status === "open" && (teams?.length ?? 0) >= 2 && (
              <button
                onClick={handleGenerate}
                disabled={busy}
                className="w-full rounded-xl bg-primary text-primary-foreground py-3 font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
                Generate bracket & start
              </button>
            )}
          </div>
        )}

        {tab === "teams" && (
          <div className="space-y-4">
            {tournament.status === "open" && !myTeam && uid && (
              <Link
                to="/tournaments/$tournamentId/register"
                params={{ tournamentId }}
                className="block rounded-2xl border border-primary/40 bg-primary/10 p-4 text-center text-sm font-semibold text-primary"
              >
                Register your team
                {tournament.fee_cents ? ` · RM ${(tournament.fee_cents / 100).toFixed(2)}` : ""}
              </Link>
            )}
            {isHost && (
              <Link
                to="/tournaments/$tournamentId/manage"
                params={{ tournamentId }}
                className="block rounded-2xl border border-border bg-card/60 p-3 text-center text-sm"
              >
                Organizer console →
              </Link>
            )}
            <div className="space-y-2">
              {(teams ?? []).map((t) => (
                <div
                  key={t.id}
                  className="rounded-xl border border-border bg-card/60 p-3 flex items-center justify-between"
                >
                  <div>
                    <div className="text-sm font-medium">
                      <span className="text-muted-foreground mr-2">#{t.seed ?? "-"}</span>
                      {t.name}
                    </div>
                  </div>
                  {(t.captain_id === uid || isHost) && tournament.status === "open" && (
                    <div className="flex items-center gap-3">
                      {t.captain_id === uid && (tournament.fee_cents ?? 0) > 0 && (
                        <CancelRegistrationButton
                          teamId={t.id}
                          startsAt={(tournament as any).starts_at ?? null}
                          onDone={() => {
                            qc.invalidateQueries({ queryKey: ["t-teams", tournamentId] });
                          }}
                          run={cancelReg}
                        />
                      )}
                      <button
                        onClick={async () => {
                          await withdraw({ data: { team_id: t.id } });
                          qc.invalidateQueries({ queryKey: ["t-teams", tournamentId] });
                        }}
                        className="text-xs text-muted-foreground hover:text-destructive"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {(teams?.length ?? 0) === 0 && (
                <p className="text-sm text-muted-foreground">No teams registered yet.</p>
              )}
            </div>
          </div>
        )}

        {tab === "bracket" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-mist">
                Knockout tree
              </p>
              <MvpDrawer mvps={leaderboard ?? []} />
            </div>
            {(matches?.length ?? 0) === 0 ? (
              <p className="text-sm text-muted-foreground">Bracket not generated yet.</p>
            ) : (
              <Bracket matches={matches ?? []} teamNames={teamNames} teamClubs={teamClubs} />
            )}
          </div>
        )}

        {tab === "standings" && (
          <div>
            {(matches?.length ?? 0) === 0 ? (
              <p className="text-sm text-muted-foreground">Schedule not generated yet.</p>
            ) : (
              <StandingsTable
                matches={matches ?? []}
                teams={(teams ?? []).map((t) => ({ id: t.id, name: t.name }))}
              />
            )}
            <div className="mt-6 space-y-2">
              <div className="text-xs uppercase tracking-wider text-muted-foreground">Fixtures</div>
              {(matches ?? []).map((m) => (
                <Link
                  key={m.id}
                  to="/tournaments/$tournamentId/matches/$matchId"
                  params={{ tournamentId, matchId: m.id }}
                  className="block rounded-xl border border-border bg-card/60 p-3 text-sm flex items-center justify-between"
                >
                  <span>
                    {teamNames[m.home_team_id ?? ""] ?? "TBD"} vs{" "}
                    {teamNames[m.away_team_id ?? ""] ?? "TBD"}
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {m.completed_at ? `${m.home_score}–${m.away_score}` : "—"}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}

        {tab === "leaderboard" && <LeaderboardList mvps={leaderboard ?? []} />}
      </div>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-card/60 p-3">
      <div className="text-xs uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1.5">
        {icon} {label}
      </div>
      <div className="mt-1 font-semibold">{value}</div>
    </div>
  );
}

function CancelRegistrationButton({
  teamId,
  startsAt,
  onDone,
  run,
}: {
  teamId: string;
  startsAt: string | null;
  onDone: () => void;
  run: (args: { data: { team_id: string; reason?: string } }) => Promise<any>;
}) {
  const [busy, setBusy] = useState(false);
  const hoursUntil = startsAt ? (new Date(startsAt).getTime() - Date.now()) / 3_600_000 : Infinity;
  const withinWindow = hoursUntil >= 48;
  const tooltip = withinWindow
    ? "Cancel & request refund"
    : "Cancellation closed (within 48h of start)";
  return (
    <button
      disabled={busy || !withinWindow}
      title={tooltip}
      onClick={async () => {
        if (!confirm("Cancel your registration and request a refund?")) return;
        setBusy(true);
        try {
          await run({ data: { team_id: teamId, reason: "user_cancel" } });
          toast.success("Registration cancelled. Refund queued.");
          onDone();
        } catch (e) {
          toast.error((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
      className="text-xs text-amber-600 hover:text-amber-700 disabled:opacity-40 disabled:cursor-not-allowed"
    >
      Cancel & refund
    </button>
  );
}
