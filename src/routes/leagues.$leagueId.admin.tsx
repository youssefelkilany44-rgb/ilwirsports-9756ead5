/**
 * /leagues/$leagueId/admin: the scoped League Admin sub-panel (spec 024 US6, FR-024..FR-027, FR-033).
 * A league staff member sees the seven stages for this league only. Anyone else sees
 * "You do not have league staff access". Stages without their bit are read only, with the reason.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { LeagueAdminShell, type ShellStage } from "@/components/leagues/admin/LeagueAdminShell";
import { FixtureGenerationControl, type FixtureSeasonOption } from "@/components/leagues/admin/FixtureGenerationControl";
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
}

const fixtureSeasonStatuses = ["draft", "open", "active", "completed", "archived"] as const satisfies readonly FixtureSeasonOption["status"][];
const fixtureSeasonsSchema = z.array(
  z.object({
    id: z.string().uuid(),
    name: z.string().min(1),
    status: z.enum(fixtureSeasonStatuses),
    created_at: z.string().min(1),
  }),
);

/** Staff may see draft/hidden seasons through the scoped projection even when ordinary RLS hides them. */
async function loadFixtureSeasons(leagueId: string): Promise<FixtureSeasonOption[]> {
  const { data, error } = await (supabase as any).rpc("league_staff_fixture_seasons", {
    p_league_id: leagueId,
  });
  if (error) throw new Error("Could not read the available fixture seasons.");
  const parsed = fixtureSeasonsSchema.safeParse(data);
  if (!parsed.success) throw new Error("Could not verify the available fixture seasons.");
  return parsed.data
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id))
    .map(({ id, name, status }) => ({ id, name, status }));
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
  if (seasonIds.length > 0) {
    const [t, f, p] = await Promise.all([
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
    ]);
    for (const r of [t, f, p]) if (r.error) throw new Error(r.error.message);
    teams = t.count ?? 0;
    fixtures = f.count ?? 0;
    results = p.count ?? 0;
  }

  return {
    seasonIds,
    leagueName: (league.data?.name as string | undefined) ?? null,
    counts: { setup: seasonIds.length, teams, fixtures, results },
  };
}

function LeagueStaffAdminPage() {
  const { leagueId } = Route.useParams();
  const { t } = useI18n();
  const [fixtureSeasonId, setFixtureSeasonId] = useState<string | null>(null);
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
  const fixtureAccess = stageAccess("fixtures", grants, leagueId, now);

  const overviewQuery = useQuery({
    queryKey: ["league-staff", "overview", leagueId],
    queryFn: () => loadOverview(leagueId),
    enabled: hasAccess,
  });

  const fixtureSeasonsQuery = useQuery({
    queryKey: ["league-staff", "fixture-seasons", leagueId],
    queryFn: () => loadFixtureSeasons(leagueId),
    enabled: fixtureAccess.access === "editable",
    retry: false,
    refetchOnWindowFocus: false,
  });

  const firstSeasonId = overviewQuery.data?.seasonIds[0] ?? null;
  const readinessQuery = useQuery({
    queryKey: ["league-staff", "close-readiness", firstSeasonId],
    enabled: hasAccess && firstSeasonId !== null,
    queryFn: () => readinessFn({ data: { season_id: firstSeasonId ?? "" } }),
  });

  const blockerCount = readinessQuery.data ? closeBlockers(readinessQuery.data).length : null;
  const counts = overviewQuery.data?.counts;
  const fixtureSeasons = fixtureSeasonsQuery.isSuccess ? fixtureSeasonsQuery.data : [];
  const defaultFixtureSeason = fixtureSeasons.find((season) => season.status === "active") ?? fixtureSeasons[0] ?? null;
  const fixtureSeason = fixtureSeasons.find((season) => season.id === fixtureSeasonId) ?? defaultFixtureSeason;
  const fixtureSeasonListState = fixtureSeasonsQuery.isError
    ? "error"
    : fixtureSeasonsQuery.isPending
      ? "loading"
      : "ready";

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
    const access = key === "fixtures" ? fixtureAccess : stageAccess(key, grants, leagueId, now);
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
        leagueId={leagueId}
        leagueName={overviewQuery.data?.leagueName ?? null}
        hasAccess={hasAccess}
        stages={stages}
        loading={loading}
        error={error}
        details={{
          fixtures: (
            <FixtureGenerationControl
              key={fixtureSeason?.id ?? "no-fixture-season"}
              leagueId={leagueId}
              season={fixtureSeason}
              seasons={fixtureSeasons}
              onSeasonChange={setFixtureSeasonId}
              seasonListState={fixtureSeasonListState}
              onRetrySeasons={() => void fixtureSeasonsQuery.refetch()}
            />
          ),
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
