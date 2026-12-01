/**
 * Team HQ — the captain's surface for one Team League team.
 *
 * Until migration 20260831050000 a team was a name and a captain id, so there
 * was nowhere in the app that answered "who plays for us". This route is that
 * place: the season roster, and a team sheet per upcoming fixture with the
 * two-hour lock counting down.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { SignInToContinue } from "@/components/auth/SignInToContinue";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Shield, CalendarDays, QrCode } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useUserId } from "@/hooks/use-user-id";
import { BackButton } from "@/components/navigation/BackButton";
import { RosterBoard } from "@/components/leagues/RosterBoard";
import { MatchdaySquadSheet } from "@/components/leagues/MatchdaySquadSheet";
import { SquadLockChip, useSquadLock } from "@/components/leagues/SquadLockChip";
import { ScoreSheet } from "@/components/leagues/ScoreSheet";
import { CaptainMatchReport } from "@/components/leagues/CaptainMatchReport";
import { MvpVote } from "@/components/leagues/MvpVote";
import { PostponeRequest } from "@/components/leagues/PostponeRequest";
import { listPublicLeagueTeams } from "@/lib/public-league-teams";
import { ClubAffiliationBadge } from "@/components/clubs/ClubAffiliationBadge";
import { TeamSquadAndResults } from "@/components/leagues/TeamSquadAndResults";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/leagues_/$leagueId/team/$teamId")({
  head: () => ({ meta: [{ title: "Team HQ — ILWIR" }] }),
  component: TeamHq,
});

type Fixture = {
  id: string;
  round: number;
  status: string;
  scheduled_at: string | null;
  home_team_id: string;
  away_team_id: string;
  home_squad_locked_at: string | null;
  away_squad_locked_at: string | null;
  home: { name: string } | null;
  away: { name: string } | null;
  postpone_requested_at: string | null;
  postpone_reason: string | null;
  postpone_decision: string | null;
  session_id: string | null;
};

function TeamHq() {
  const { leagueId, teamId } = Route.useParams();
  const uid = useUserId();
  const { t } = useI18n();
  const [tab, setTab] = useState<"roster" | "matchday" | "results">("roster");
  const [fixtureId, setFixtureId] = useState<string | null>(null);
  const [resultId, setResultId] = useState<string | null>(null);

  const { data: team, isLoading } = useQuery({
    queryKey: ["league-team", teamId],
    queryFn: async () => {
      // STEP 0: league_teams' only SELECT policy is "captain reads own" — a
      // direct read returns zero rows for every squad player who is not the
      // captain, and Team HQ would render "Team not found" for the whole
      // roster. The SECURITY DEFINER RPC returns the row to everyone.
      const rows = await listPublicLeagueTeams(supabase, { _team_ids: [teamId] });
      const t = rows[0];
      if (!t) return null;
      const { data: seasonNameRow } = await supabase
        .from("league_seasons")
        .select("name")
        .eq("id", t.season_id)
        .maybeSingle();
      return {
        id: t.id,
        name: t.name,
        season_id: t.season_id,
        captain_user_id: t.captain_user_id,
        status: t.status,
        club_id: t.club_id,
        league_seasons: { name: (seasonNameRow as any)?.name ?? null },
      };
    },
  });

  const { data: fixtures } = useQuery({
    enabled: !!team?.season_id,
    queryKey: ["league-team-fixtures", teamId],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("league_fixtures")
        .select(
          "id, round, status, scheduled_at, session_id, home_team_id, away_team_id, home_squad_locked_at, away_squad_locked_at, postpone_requested_at, postpone_reason, postpone_decision, home:home_team_id(name), away:away_team_id(name)",
        )
        .eq("season_id", team!.season_id)
        .or(`home_team_id.eq.${teamId},away_team_id.eq.${teamId}`)
        .order("round", { ascending: true });
      return (data ?? []) as Fixture[];
    },
  });

  // Team club identity, from the RPC's club_id — never from a direct
  // league_teams read (STEP 0). The badge filters directory hubs itself.
  const { data: teamClub } = useQuery({
    enabled: !!team?.club_id,
    queryKey: ["team-hq-club", team?.club_id],
    queryFn: async () => {
      const { data } = await (supabase.from("clubs") as any)
        .select("id, name, logo_url, listing_kind")
        .eq("id", team!.club_id)
        .maybeSingle();
      return (data ?? null) as { id: string; name: string; logo_url: string | null; listing_kind: string | null } | null;
    },
  });

  if (!uid) {
    return (
      <SignInToContinue message={t("league.hq.signIn")} />
    );
  }
  if (isLoading) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="size-5 animate-spin text-mist" />
      </div>
    );
  }
  if (!team) {
    return <div className="p-8 text-center text-sm text-mist">{t("league.hq.notFound")}</div>;
  }

  const all = fixtures ?? [];
  // Matchday is what is still to come; Results is what has been played and now
  // needs a captain's signature on its score sheet.
  const upcoming = all.filter((f) => f.status !== "played");
  const played = all.filter((f) => f.status === "played");
  const selected = upcoming.find((f) => f.id === fixtureId) ?? upcoming[0] ?? null;
  const selectedResult = played.find((f) => f.id === resultId) ?? played[0] ?? null;
  const opponentOf = (f: Fixture) =>
    (f.home_team_id === teamId ? f.away?.name : f.home?.name) ?? "TBC";

  return (
    <div className="min-h-dvh pb-[calc(var(--bottom-nav-h)+1.25rem)]">
      <div className="flex items-center gap-3 px-4 pt-6">
        <BackButton fallbackTo="/compete" />
        <div className="min-w-0 flex-1">
          <p className="text-[10px] uppercase tracking-[0.3em] text-emerald-glow">{t("league.hq.eyebrow")}</p>
          <h1 className="inline-flex items-center gap-2 truncate text-xl font-semibold">
            <Shield className="size-5 shrink-0 text-primary" /> {team.name}
          </h1>
          <div className="mt-1">
            <ClubAffiliationBadge
              clubId={team.club_id ?? null}
              clubName={teamClub?.name ?? null}
              logoUrl={teamClub?.logo_url ?? null}
              size="sm"
            />
          </div>
          {team.league_seasons?.name && (
            <p className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.14em] text-mist">
              {team.league_seasons.name}
            </p>
          )}
        </div>
        <Link
          to="/leagues/$leagueId"
          params={{ leagueId }}
          className="shrink-0 text-[10px] font-bold uppercase tracking-[0.2em] text-mist"
        >
          {t("league.hq.leagueLink")}
        </Link>
      </div>

      {/* Team page content (spec 024 T034): squad by display name and confirmed results, above the captain tabs. */}
      <div className="mt-5 px-4">
        <TeamSquadAndResults teamId={teamId} />
      </div>

      <div className="mt-5 flex gap-2 px-4">
        {(
          [
            ["roster", "league.hq.tab.roster"],
            ["matchday", "league.hq.tab.matchday"],
            ["results", "league.hq.tab.results"],
          ] as const
        ).map(([key, labelKey]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-full border px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] ${
              tab === key
                ? "border-primary bg-primary/10 text-primary"
                : "border-border text-mist"
            }`}
          >
            {t(labelKey)}
          </button>
        ))}
      </div>

      <div className="mt-5 px-4">
        {/* Results is checked before the empty-fixture guard: a finished season
            has nothing upcoming, and that is exactly when results matter. */}
        {tab === "roster" ? (
          <RosterBoard teamId={teamId} />
        ) : tab === "results" ? (
          played.length === 0 ? (
            <div className="rounded-2xl border border-border bg-card/40 p-6 text-center text-sm text-mist">
              {t("league.hq.results.empty")}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {played.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setResultId(f.id)}
                    className={`flex shrink-0 flex-col items-start gap-1 rounded-2xl border px-4 py-3 text-left ${
                      selectedResult?.id === f.id
                        ? "border-primary bg-primary/5"
                        : "border-border bg-card/40"
                    }`}
                  >
                    <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-mist">
                      {t("league.hq.fixture.round", { round: f.round })}
                    </span>
                    <span className="max-w-[10rem] truncate text-sm text-pearl">
                      {t("league.hq.fixture.vs", { team: opponentOf(f) })}
                    </span>
                  </button>
                ))}
              </div>

              {selectedResult && (
                <>
                  <ScoreSheet
                    key={`sheet-${selectedResult.id}`}
                    fixtureId={selectedResult.id}
                    homeTeamId={selectedResult.home_team_id}
                    awayTeamId={selectedResult.away_team_id}
                    homeName={selectedResult.home?.name ?? "Home"}
                    awayName={selectedResult.away?.name ?? "Away"}
                  />
                  {uid && team?.captain_user_id === uid && (
                    <CaptainMatchReport
                      key={`captain-${selectedResult.id}`}
                      fixtureId={selectedResult.id}
                      teamId={teamId}
                      homeTeamId={selectedResult.home_team_id}
                      awayTeamId={selectedResult.away_team_id}
                      homeName={selectedResult.home?.name ?? "Home"}
                      awayName={selectedResult.away?.name ?? "Away"}
                      myUserId={uid}
                      matchPlayed={selectedResult.status === "played"}
                    />
                  )}
                  <MvpVote
                    key={`mvp-${selectedResult.id}`}
                    fixtureId={selectedResult.id}
                    homeTeamId={selectedResult.home_team_id}
                    homeName={selectedResult.home?.name ?? "Home"}
                    awayName={selectedResult.away?.name ?? "Away"}
                    myUserId={uid}
                  />
                </>
              )}
            </div>
          )
        ) : upcoming.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card/40 p-6 text-center text-sm text-mist">
            {t("league.hq.fixtures.empty")}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {upcoming.map((f) => (
                <FixturePill
                  key={f.id}
                  fixture={f}
                  teamId={teamId}
                  active={selected?.id === f.id}
                  onSelect={() => setFixtureId(f.id)}
                />
              ))}
            </div>

            {/* Matchday check-in is the session QR that has existed since
                20260512205650. A fixture scheduled as a session inherits it —
                what was missing was any way to get to it from here. */}
            {selected &&
              (selected.session_id ? (
                <Link
                  to="/sessions/$sessionId/qr"
                  params={{ sessionId: selected.session_id }}
                  search={{ u: undefined, token: undefined }}
                  className="flex items-center gap-2.5 rounded-2xl border border-emerald-glow/35 bg-emerald-glow/5 px-4 py-3"
                >
                  <QrCode className="size-4 shrink-0 text-emerald-glow" />
                  <span className="min-w-0 flex-1 text-sm text-pearl">{t("league.hq.matchday.pass")}</span>
                  <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.16em] text-mist">
                    {t("league.hq.matchday.scanIn")}
                  </span>
                </Link>
              ) : (
                <p className="rounded-2xl border border-border bg-card/40 px-4 py-3 text-[12px] text-mist">
                  {t("league.hq.matchday.noCheckin")}
                </p>
              ))}

            {selected && (
              <PostponeRequest
                key={`pp-${selected.id}`}
                fixtureId={selected.id}
                fixtureStatus={selected.status}
                requestedAt={selected.postpone_requested_at}
                reason={selected.postpone_reason}
                decision={selected.postpone_decision}
                canRequest={team.captain_user_id === uid}
                canDecide={false}
              />
            )}

            {selected && (
              <MatchdaySquadSheet
                key={selected.id}
                fixtureId={selected.id}
                teamId={teamId}
                opponentName={
                  selected.home_team_id === teamId
                    ? (selected.away?.name ?? null)
                    : (selected.home?.name ?? null)
                }
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function FixturePill({
  fixture,
  teamId,
  active,
  onSelect,
}: {
  fixture: Fixture;
  teamId: string;
  active: boolean;
  onSelect: () => void;
}) {
  const { t } = useI18n();
  const isHome = fixture.home_team_id === teamId;
  const lockedAt = isHome ? fixture.home_squad_locked_at : fixture.away_squad_locked_at;
  const lock = useSquadLock(fixture.scheduled_at, lockedAt);
  const opponent = (isHome ? fixture.away?.name : fixture.home?.name) ?? "TBC";
  const side = isHome ? t("league.hq.fixture.home") : t("league.hq.fixture.away");

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex shrink-0 flex-col items-start gap-1.5 rounded-2xl border px-4 py-3 text-left ${
        active ? "border-primary bg-primary/5" : "border-border bg-card/40"
      }`}
    >
      <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-mist">
        {t("league.hq.fixture.roundSide", { round: fixture.round, side })}
      </span>
      <span className="max-w-[10rem] truncate text-sm text-pearl">
        {t("league.hq.fixture.vs", { team: opponent })}
      </span>
      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-mist">
        <CalendarDays className="size-3" />
        {fixture.scheduled_at
          ? new Date(fixture.scheduled_at).toLocaleString(undefined, {
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })
          : t("league.hq.fixture.notScheduled")}
      </span>
      <SquadLockChip state={lock} />
    </button>
  );
}
