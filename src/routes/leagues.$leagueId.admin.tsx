/**
 * /leagues/$leagueId/admin: the scoped League Admin sub-panel (spec 024 US6, FR-024..FR-027, FR-033).
 * A league staff member sees the seven stages for this league only. Anyone else sees
 * "You do not have league staff access". Stages without their bit are read only, with the reason.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { LeagueAdminShell, type ShellStage } from "@/components/leagues/admin/LeagueAdminShell";
import { CloseStagePanel } from "@/components/leagues/admin/CloseStagePanel";
import { STAGE_ORDER, stageAccess } from "@/components/leagues/admin/stage-model";
import { canAct, STAFF_STAGE_KEYS, type LeagueStaffGrant } from "@/lib/leagues/staff-stages";
import { myLeagueStaffGrants, type StaffRpc } from "@/lib/leagues/staff-grants";
import { closeBlockers } from "@/lib/leagues/season-close-blockers";
import { getSeasonCloseReadiness } from "@/lib/season-close-readiness.functions";

export const Route = createFileRoute("/leagues/$leagueId/admin")({
  component: LeagueStaffAdminPage,
});

/** Bridges the typed wrapper to the Supabase client. M4 RPCs are not in the generated types yet. */
const rpc: StaffRpc = (name, args) =>
  supabase.rpc(name as never, args as never) as unknown as PromiseLike<{
    data: unknown;
    error: { message: string } | null;
  }>;

interface Overview {
  seasonIds: string[];
  leagueName: string | null;
  counts: { setup: number; teams: number; fixtures: number; results: number };
  fixtures: Array<{ id: string; label: string }>;
}

/** Counts for the seven stages. Reads go through the viewer's RLS; staff-only rows may not be visible here (see report). */
async function loadOverview(leagueId: string): Promise<Overview> {
  const [league, seasons] = await Promise.all([
    supabase.from("leagues").select("name").eq("id", leagueId).maybeSingle(),
    supabase.from("league_seasons").select("id").eq("league_id", leagueId),
  ]);
  if (league.error) throw new Error(league.error.message);
  if (seasons.error) throw new Error(seasons.error.message);

  const seasonIds = (seasons.data ?? []).map((s) => s.id as string);
  let teams = 0;
  let fixtures = 0;
  let results = 0;
  let mediaFixtures: Overview["fixtures"] = [];
  if (seasonIds.length > 0) {
    const [t, f, p, fx] = await Promise.all([
      supabase
        .from("league_teams")
        .select("id", { count: "exact", head: true })
        .in("season_id", seasonIds),
      supabase
        .from("league_fixtures")
        .select("id", { count: "exact", head: true })
        .in("season_id", seasonIds),
      supabase
        .from("league_fixtures")
        .select("id", { count: "exact", head: true })
        .in("season_id", seasonIds)
        .eq("status", "played"),
      supabase
        .from("league_fixtures")
        .select("id, round, home:home_team_id(name), away:away_team_id(name)")
        .in("season_id", seasonIds)
        .order("round", { ascending: true }),
    ]);
    for (const r of [t, f, p, fx]) if (r.error) throw new Error(r.error.message);
    teams = t.count ?? 0;
    fixtures = f.count ?? 0;
    results = p.count ?? 0;
    mediaFixtures = (
      (fx.data ?? []) as unknown as Array<{
        id: string;
        round: number | null;
        home: { name: string } | null;
        away: { name: string } | null;
      }>
    ).map((row) => ({
      id: row.id,
      label: `Round ${row.round ?? "—"} · ${row.home?.name ?? "TBD"} v ${row.away?.name ?? "TBD"}`,
    }));
  }

  return {
    seasonIds,
    leagueName: (league.data?.name as string | undefined) ?? null,
    counts: { setup: seasonIds.length, teams, fixtures, results },
    fixtures: mediaFixtures,
  };
}

function LeagueStaffAdminPage() {
  const { leagueId } = Route.useParams();
  const { t } = useI18n();
  const readinessFn = useServerFn(getSeasonCloseReadiness);

  const grantsQuery = useQuery({
    queryKey: ["league-staff", "my-grants"],
    queryFn: async (): Promise<LeagueStaffGrant[]> => {
      const result = await myLeagueStaffGrants(rpc);
      if (!result.ok) throw new Error(result.error);
      return result.grants;
    },
  });

  const now = new Date();
  const grants = grantsQuery.data ?? [];
  const hasAccess = grants.some(
    (g) => g.league_id === leagueId && STAFF_STAGE_KEYS.some((s) => canAct(s, g, leagueId, now)),
  );

  const overviewQuery = useQuery({
    queryKey: ["league-staff", "overview", leagueId],
    queryFn: () => loadOverview(leagueId),
    enabled: hasAccess,
  });

  const firstSeasonId = overviewQuery.data?.seasonIds[0] ?? null;
  const readinessQuery = useQuery({
    queryKey: ["league-staff", "close-readiness", firstSeasonId],
    enabled: hasAccess && firstSeasonId !== null,
    queryFn: () => readinessFn({ data: { season_id: firstSeasonId ?? "" } }),
  });

  const blockerCount = readinessQuery.data ? closeBlockers(readinessQuery.data).length : null;
  const counts = overviewQuery.data?.counts;

  const countFor = (key: (typeof STAGE_ORDER)[number]): number | null => {
    if (!counts) return null;
    if (key === "setup") return counts.setup;
    if (key === "teams") return counts.teams;
    if (key === "fixtures") return counts.fixtures;
    if (key === "results") return counts.results;
    if (key === "close") return blockerCount;
    return null;
  };

  const stages: ShellStage[] = STAGE_ORDER.map((key) => {
    const access = stageAccess(key, grants, leagueId, now);
    return {
      key,
      count: countFor(key),
      access: access.access,
      reason: access.access === "read_only" ? access.reason : null,
    };
  });

  const loading = grantsQuery.isPending || (hasAccess && overviewQuery.isPending);
  const error = grantsQuery.error?.message ?? overviewQuery.error?.message ?? null;

  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6">
      <LeagueAdminShell
        leagueName={overviewQuery.data?.leagueName ?? null}
        hasAccess={hasAccess}
        stages={stages}
        leagueId={leagueId}
        mediaFixtures={overviewQuery.data?.fixtures ?? []}
        loading={loading}
        error={error}
        details={{
          close: (
            <CloseStagePanel
              readiness={readinessQuery.data ?? null}
              loading={readinessQuery.isFetching}
              error={readinessQuery.isError ? t("league.staff.error") : null}
            />
          ),
        }}
      />
    </main>
  );
}
