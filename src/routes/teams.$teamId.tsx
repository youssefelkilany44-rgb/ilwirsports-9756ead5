/**
 * Spec 022 T211 / T212 / T213 — one Team League team.
 *
 * The team row comes from the SECURITY DEFINER RPC, because `league_teams` has
 * only a "captain reads own" policy and a direct read would render "not found"
 * for every squad member who is not the captain.
 *
 * The roster is read through `listTeamRoster` and classified with
 * `toSection`, not with an error-only check: an empty array from an RLS-filtered
 * read is not the same fact as an empty squad. `trustEmpty` is true only for a
 * viewer who may actually read the table (any signed-in user — `league_team_players`
 * is authenticated-wide), so an empty result for that viewer is truthful and is
 * never dressed up as "private".
 *
 * Nothing here invents a crest, a venue or a manager: `league_teams` has no such
 * columns.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Shield, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SignInToContinue } from "@/components/auth/SignInToContinue";
import { useUserId } from "@/hooks/use-user-id";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { BackButton } from "@/components/navigation/BackButton";
import { listPublicLeagueTeams } from "@/lib/public-league-teams";
import { listTeamRoster } from "@/lib/league-roster.functions";
import { toSection } from "@/lib/club-sections";
import { rosterVisibility, type RosterPlayer } from "@/lib/team-directory";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/teams/$teamId")({
  head: () => ({ meta: [{ title: "Team — ILWIR" }] }),
  component: TeamProfile,
});

type Fixture = {
  id: string;
  round: number;
  status: string;
  scheduled_at: string | null;
  home_team_id: string;
  away_team_id: string;
  home_score: number | null;
  away_score: number | null;
  home: { name: string } | null;
  away: { name: string } | null;
};

function TeamProfile() {
  const { teamId } = Route.useParams();
  const { t } = useI18n();
  const uid = useUserId();
  const fetchRoster = useServerFn(listTeamRoster);

  const { data: team, isLoading, isError, refetch } = useQuery({
    queryKey: ["team-profile", teamId],
    enabled: !!uid,
    queryFn: async () => {
      const rows = await listPublicLeagueTeams(supabase, { _team_ids: [teamId] });
      const row = rows[0];
      if (!row) return null;

      const [seasonRes, clubRes] = await Promise.all([
        supabase
          .from("league_seasons")
          .select("id, name, leagues(name, sport)")
          .eq("id", row.season_id)
          .maybeSingle(),
        row.club_id
          ? supabase.from("clubs").select("id, name, region").eq("id", row.club_id).maybeSingle()
          : Promise.resolve({ data: null }),
      ]);

      const season = seasonRes.data as unknown as {
        name: string | null;
        leagues: { name: string | null; sport: string | null } | null;
      } | null;
      const club = clubRes.data as unknown as {
        id: string;
        name: string | null;
        region: string | null;
      } | null;

      return {
        id: row.id,
        name: row.name,
        status: row.status,
        seasonId: row.season_id,
        seasonName: season?.name ?? null,
        leagueName: season?.leagues?.name ?? null,
        sport: season?.leagues?.sport ?? null,
        clubName: club?.name ?? null,
        region: club?.region ?? null,
        captainUserId: row.captain_user_id,
        captainName: row.captain_display_name,
      };
    },
  });

  const { data: rosterSection } = useQuery({
    queryKey: ["team-roster", teamId, uid],
    enabled: !!uid && !!team,
    queryFn: async () => {
      const result = await fetchRoster({ data: { team_id: teamId } }).then(
        (data) => ({ data, error: null }),
        (error: unknown) => ({ data: null, error }),
      );
      return toSection(result, { trustEmpty: !!uid });
    },
  });

  const { data: fixtures } = useQuery({
    queryKey: ["team-fixtures", team?.seasonId, teamId],
    enabled: !!team?.seasonId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("league_fixtures")
        .select(
          "id, round, status, scheduled_at, home_team_id, away_team_id, home_score, away_score, home:home_team_id(name), away:away_team_id(name)",
        )
        .eq("season_id", team!.seasonId)
        .or(`home_team_id.eq.${teamId},away_team_id.eq.${teamId}`)
        .order("round", { ascending: true });
      if (error) throw error;
      return (data ?? []) as Fixture[];
    },
  });

  if (!uid) return <SignInToContinue message={t("teams.subtitle")} />;

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">
        <Loader2 className="size-5 animate-spin" aria-hidden />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="min-h-screen bg-background px-4 pt-6">
        <ErrorState
          title={t("teams.error")}
          action={
            <button
              type="button"
              onClick={() => refetch()}
              className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
            >
              {t("teams.retry")}
            </button>
          }
        />
      </div>
    );
  }

  if (!team) {
    return (
      <div className="min-h-screen bg-background px-4 pt-6">
        <BackButton fallbackTo="/teams" />
        <EmptyState icon={Shield} title={t("teams.notFound")} />
      </div>
    );
  }

  const players: RosterPlayer[] = (rosterSection?.data?.players ?? []).map((p: any) => ({
    userId: p.user_id as string,
    displayName: (p.profiles?.display_name ?? null) as string | null,
    shirtNumber: (p.shirt_number ?? null) as number | null,
  }));
  const isMember = players.some((p) => p.userId === uid);
  const view = rosterVisibility({ isMember, captainUserId: team.captainUserId, roster: players });

  const played = (fixtures ?? []).filter((f) => f.home_score !== null && f.away_score !== null);
  const upcoming = (fixtures ?? []).filter((f) => f.home_score === null || f.away_score === null);

  return (
    <div className="min-h-screen bg-background pb-[calc(var(--bottom-nav-h)+1.25rem)]">
      <div className="px-4 pt-4">
        <BackButton fallbackTo="/teams" />
      </div>

      <header className="mt-2 px-4">
        <div className="flex items-start gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-emerald-core/10 text-emerald-glow">
            <Shield className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold text-foreground">{team.name}</h1>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {[team.leagueName, team.sport, team.region].filter(Boolean).join(" · ") ||
                t("teams.noSeason")}
            </p>
          </div>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl border border-border bg-card p-3">
            <dt className="text-muted-foreground">{t("teams.captain")}</dt>
            <dd className="mt-0.5 truncate font-medium text-foreground">
              {team.captainName ?? "—"}
            </dd>
          </div>
          <div className="rounded-xl border border-border bg-card p-3">
            <dt className="text-muted-foreground">{t("teams.season")}</dt>
            <dd className="mt-0.5 truncate font-medium text-foreground">
              {team.seasonName ?? t("teams.noSeason")}
            </dd>
          </div>
          <div className="rounded-xl border border-border bg-card p-3">
            <dt className="text-muted-foreground">{t("teams.club")}</dt>
            <dd className="mt-0.5 truncate font-medium text-foreground">
              {team.clubName ?? t("teams.noClub")}
            </dd>
          </div>
          <div className="rounded-xl border border-border bg-card p-3">
            <dt className="text-muted-foreground">{t("teams.squad")}</dt>
            <dd className="mt-0.5 truncate font-medium text-foreground">
              {rosterSection?.state === "unavailable" ? "—" : players.length}
            </dd>
          </div>
        </dl>
      </header>

      <section className="mt-6 px-4" aria-labelledby="team-squad">
        <h2 id="team-squad" className="font-display text-sm font-semibold text-foreground">
          {view.mode === "list" ? t("teams.squad") : t("teams.leaders")}
        </h2>

        {rosterSection?.state === "unavailable" ? (
          <p className="mt-2 rounded-xl border border-border bg-card p-4 text-xs text-muted-foreground">
            {t("teams.restricted")}
          </p>
        ) : view.mode === "summary" && view.count === 0 ? (
          <EmptyState icon={Users} title={t("teams.empty.title")} />
        ) : view.mode === "summary" ? (
          <>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("teams.count").replace("{count}", String(view.count))}
            </p>
            <ul className="mt-2 space-y-1.5">
              {view.leaders.map((p) => (
                <li
                  key={p.userId}
                  className="flex items-center justify-between rounded-xl border border-border bg-card px-3 py-2 text-xs"
                >
                  <span className="truncate text-foreground">{p.displayName ?? "—"}</span>
                  <span className="text-muted-foreground">{p.shirtNumber ?? "—"}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {view.players.map((p) => (
              <li
                key={p.userId}
                className="flex items-center justify-between rounded-xl border border-border bg-card px-3 py-2 text-xs"
              >
                <span className="truncate text-foreground">{p.displayName ?? "—"}</span>
                <span className="text-muted-foreground">{p.shirtNumber ?? "—"}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {upcoming.length > 0 && (
        <section className="mt-6 px-4" aria-labelledby="team-upcoming">
          <h2 id="team-upcoming" className="font-display text-sm font-semibold text-foreground">
            {t("teams.upcoming")}
          </h2>
          <ul className="mt-2 space-y-1.5">
            {upcoming.map((f) => (
              <li
                key={f.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs"
              >
                <span className="truncate text-foreground">
                  {f.home?.name ?? "—"} v {f.away?.name ?? "—"}
                </span>
                <span className="shrink-0 text-muted-foreground">
                  {f.scheduled_at ? new Date(f.scheduled_at).toLocaleDateString() : "—"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {played.length > 0 && (
        <section className="mt-6 px-4" aria-labelledby="team-results">
          <h2 id="team-results" className="font-display text-sm font-semibold text-foreground">
            {t("teams.results")}
          </h2>
          <ul className="mt-2 space-y-1.5">
            {played.map((f) => (
              <li
                key={f.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs"
              >
                <span className="truncate text-foreground">
                  {f.home?.name ?? "—"} {f.home_score}–{f.away_score} {f.away?.name ?? "—"}
                </span>
                <span className="shrink-0 text-muted-foreground">R{f.round}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-8 px-4">
        <Link
          to="/teams"
          className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-xs text-foreground"
        >
          {t("teams.back")}
        </Link>
      </div>
    </div>
  );
}
