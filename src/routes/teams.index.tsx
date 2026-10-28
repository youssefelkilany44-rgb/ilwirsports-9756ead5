/**
 * Spec 022 T210 / T212 — the Team League directory.
 *
 * `league_teams` is one row per team per season, and its only SELECT policy is
 * "captain reads own", so a direct read shows a captain nothing but their own
 * team. Every read here goes through the SECURITY DEFINER RPC
 * `list_public_league_teams`, the same one Team HQ uses.
 *
 * What the page shows is what the database can prove: name, season, league,
 * sport, the club and its region, the captain, and the registration status.
 * There is no crest, venue or manager column on `league_teams`, so the page
 * shows none of those rather than inventing them.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Loader2, Search, Shield, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SignInToContinue } from "@/components/auth/SignInToContinue";
import { useUserId } from "@/hooks/use-user-id";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { CompetitiveHero } from "@/components/competitive/PremiumSurfaceKit";
import { listPublicLeagueTeams } from "@/lib/public-league-teams";
import {
  filterTeams,
  regionsPresent,
  sportsPresent,
  type DirectoryTeam,
} from "@/lib/team-directory";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/teams/")({
  head: () => ({ meta: [{ title: "Teams — ILWIR" }] }),
  component: TeamsIndex,
});

type SeasonRow = {
  id: string;
  name: string | null;
  leagues: { name: string | null; sport: string | null } | null;
};

async function loadDirectory(): Promise<DirectoryTeam[]> {
  const rows = await listPublicLeagueTeams(supabase, {});
  if (!rows.length) return [];

  const seasonIds = [...new Set(rows.map((r) => r.season_id))];
  const clubIds = [...new Set(rows.map((r) => r.club_id).filter((v): v is string => !!v))];

  const [seasonRes, clubRes] = await Promise.all([
    supabase.from("league_seasons").select("id, name, leagues(name, sport)").in("id", seasonIds),
    clubIds.length
      ? supabase.from("clubs").select("id, name, region").in("id", clubIds)
      : Promise.resolve({ data: [] as { id: string; name: string | null; region: string | null }[] }),
  ]);

  const seasonById = new Map(
    ((seasonRes.data ?? []) as unknown as SeasonRow[]).map((s) => [s.id, s]),
  );
  const clubById = new Map(
    ((clubRes.data ?? []) as { id: string; name: string | null; region: string | null }[]).map(
      (c) => [c.id, c],
    ),
  );

  return rows.map((r) => {
    const season = seasonById.get(r.season_id);
    const club = r.club_id ? clubById.get(r.club_id) : undefined;
    return {
      id: r.id,
      name: r.name,
      seasonId: r.season_id,
      seasonName: season?.name ?? null,
      leagueName: season?.leagues?.name ?? null,
      sport: season?.leagues?.sport ?? null,
      clubId: r.club_id,
      clubName: club?.name ?? null,
      region: club?.region ?? null,
      captainName: r.captain_display_name,
      status: r.status,
    };
  });
}

function TeamsIndex() {
  const { t } = useI18n();
  const uid = useUserId();
  const [q, setQ] = useState("");
  const [sport, setSport] = useState("");
  const [region, setRegion] = useState("");

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["team-directory"],
    enabled: !!uid,
    queryFn: loadDirectory,
  });

  const teams = data ?? [];
  const sports = useMemo(() => sportsPresent(teams), [teams]);
  const regions = useMemo(() => regionsPresent(teams), [teams]);
  const shown = useMemo(() => filterTeams(teams, { q, sport, region }), [teams, q, sport, region]);

  if (!uid) return <SignInToContinue message={t("teams.subtitle")} />;

  return (
    <div className="min-h-screen bg-background pb-[calc(var(--bottom-nav-h)+1.25rem)]">
      <CompetitiveHero
        eyebrow={t("teams.eyebrow")}
        title={t("teams.title")}
        subtitle={t("teams.subtitle")}
      />

      <div className="mt-4 space-y-3 px-4">
        <label className="relative block">
          <span className="sr-only">{t("teams.search")}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("teams.search")}
            className="h-11 w-full rounded-full border border-border bg-card pl-9 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          />
        </label>

        <div className="flex gap-2 overflow-x-auto pb-1">
          <select
            aria-label={t("teams.sport")}
            value={sport}
            onChange={(e) => setSport(e.target.value)}
            className="h-9 shrink-0 rounded-full border border-border bg-card px-3 text-xs text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <option value="">{t("teams.all")}</option>
            {sports.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            aria-label={t("teams.region")}
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            className="h-9 shrink-0 rounded-full border border-border bg-card px-3 text-xs text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <option value="">{t("teams.all")}</option>
            {regions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-muted-foreground">
            <Loader2 className="size-5 animate-spin" aria-hidden />
            <span className="sr-only">{t("teams.title")}</span>
          </div>
        ) : isError ? (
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
        ) : shown.length === 0 ? (
          <EmptyState
            icon={Users}
            title={t("teams.empty.title")}
            description={t("teams.empty.body")}
          />
        ) : (
          <>
            <p className="px-1 text-xs text-muted-foreground">
              {t("teams.count").replace("{count}", String(shown.length))}
            </p>
            <ul className="grid gap-3 sm:grid-cols-2">
              {shown.map((team) => (
                <li key={team.id}>
                  <Link
                    to="/teams/$teamId"
                    params={{ teamId: team.id }}
                    className="flex min-h-[104px] flex-col justify-between rounded-2xl border border-border bg-card p-4 transition-colors hover:border-primary/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-emerald-core/10 text-emerald-glow">
                        <Shield className="size-4" aria-hidden />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-display text-sm font-semibold text-foreground">
                          {team.name}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {[team.leagueName, team.sport, team.region]
                            .filter(Boolean)
                            .join(" · ") || t("teams.noSeason")}
                        </p>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <span className="truncate">
                        {t("teams.captain")}: {team.captainName ?? "—"}
                      </span>
                      <span className="truncate">
                        {team.clubName ?? t("teams.noClub")}
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
