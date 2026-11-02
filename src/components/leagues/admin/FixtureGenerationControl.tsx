import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Calendar, Loader2 } from "lucide-react";
import { generateFixtures } from "@/lib/leagues.functions";
import { LINKED_FIXTURE_DATA_ERROR } from "@/lib/league-fixture-safety";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

type SeasonStatus = Database["public"]["Enums"]["league_season_status"];

export interface FixtureSeasonOption {
  id: string;
  name: string;
  status: SeasonStatus;
}

interface FixtureGenerationControlProps {
  leagueId?: string;
  season: FixtureSeasonOption | null;
  seasons?: readonly FixtureSeasonOption[];
  onSeasonChange?: (seasonId: string) => void;
  seasonListState?: "loading" | "error" | "ready";
  onRetrySeasons?: () => void;
}

const fixtureInputsSchema = z.object({
  sport: z.string().nullable(),
  played_count: z.number().int().nonnegative(),
  teams: z.array(
    z.object({ id: z.string().uuid(), roster_count: z.number().int().nonnegative() }),
  ),
  fixture_version: z.string().regex(/^[0-9a-f]{32}$/),
});

type FixtureInputs = z.infer<typeof fixtureInputsSchema>;
type Preview = Pick<FixtureInputs, "fixture_version" | "played_count" | "teams">;
type Notice = { kind: "success" | "error" | "info"; text: string };

const READ_ONLY_SEASON_STATUSES: readonly SeasonStatus[] = ["completed", "archived"];

async function readFixtureInputs(seasonId: string): Promise<FixtureInputs> {
  const { data, error } = await (supabase as any).rpc("league_staff_fixture_inputs", {
    p_season_id: seasonId,
  });
  if (error) throw new Error(error.message || "Could not read the fixture state.");
  const parsed = fixtureInputsSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error("The fixture state could not be verified. Retry before continuing.");
  }
  return parsed.data;
}

/** Shared organizer/staff schedule control. The read version is captured before confirmation and sent unchanged. */
export function FixtureGenerationControl({
  leagueId,
  season,
  seasons,
  onSeasonChange,
  seasonListState,
  onRetrySeasons,
}: FixtureGenerationControlProps) {
  const queryClient = useQueryClient();
  const generateFn = useServerFn(generateFixtures);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const inputs = useQuery({
    queryKey: ["league-fixture-generation-inputs", season?.id],
    queryFn: () => readFixtureInputs(season!.id),
    enabled: !!season?.id,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const write = useMutation({
    mutationFn: (snapshot: Preview) =>
      generateFn({
        data: {
          season_id: season!.id,
          replace_played: snapshot.played_count > 0,
          expected_fixture_version: snapshot.fixture_version,
        },
      }),
    onSuccess: async (result) => {
      setPreview(null);
      setNotice({ kind: "success", text: `Generated ${result.count} fixtures.` });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["league-fixtures", season?.id] }),
        queryClient.invalidateQueries({ queryKey: ["league-standings", season?.id] }),
        ...(leagueId
          ? [queryClient.invalidateQueries({ queryKey: ["league-staff", "overview", leagueId] })]
          : []),
      ]);
      void inputs.refetch();
    },
    onError: (error) => {
      // The request may have committed before its response was lost. Never retry from this snapshot.
      setPreview(null);
      const detail = error instanceof Error ? error.message : "";
      const stale = /stale|snapshot|(?:fixture|schedule).*changed|version/i.test(detail);
      setNotice({
        kind: "error",
        text:
          detail === LINKED_FIXTURE_DATA_ERROR
            ? LINKED_FIXTURE_DATA_ERROR
            : stale
              ? "The fixture state changed after the preview. Refresh it, then review a new preview before retrying."
              : "The fixture update could not be confirmed. Refresh the state, then review a new preview before retrying.",
      });
    },
  });

  useEffect(() => {
    setPreview(null);
    setNotice(null);
  }, [season?.id]);

  const readOnly = !!season && READ_ONLY_SEASON_STATUSES.includes(season.status);
  async function startPreview() {
    if (!season || readOnly || inputs.isPending) return;
    setNotice(null);
    setPreview(null);
    const latest = await inputs.refetch();
    if (latest.isError || !latest.data) {
      setNotice({ kind: "error", text: "Could not refresh the fixture state. Retry before confirming changes." });
      return;
    }
    if (latest.data.teams.length < 2) {
      setNotice({ kind: "error", text: "At least two confirmed teams are needed to build a schedule." });
      return;
    }
    setPreview({
      fixture_version: latest.data.fixture_version,
      played_count: latest.data.played_count,
      teams: latest.data.teams,
    });
  }

  async function refreshAfterFailure() {
    if (!season) return;
    setRefreshing(true);
    setPreview(null);
    setNotice(null);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["league-fixtures", season.id] }),
      queryClient.invalidateQueries({ queryKey: ["league-standings", season.id] }),
      ...(leagueId
        ? [
            queryClient.invalidateQueries({ queryKey: ["league-staff", "overview", leagueId] }),
            queryClient.invalidateQueries({ queryKey: ["league-staff", "fixture-seasons", leagueId] }),
            queryClient.invalidateQueries({ queryKey: ["league-console", leagueId] }),
          ]
        : []),
    ]);
    const latest = await inputs.refetch();
    setRefreshing(false);
    if (latest.isError || !latest.data) {
      setNotice({ kind: "error", text: "Could not refresh the fixture state. Try again before making another change." });
      return;
    }
    setNotice({ kind: "info", text: "State refreshed. Review a new preview before changing the schedule." });
  }

  if (seasonListState === "loading") {
    return <p role="status" className="text-sm text-muted-foreground">Reading available seasons…</p>;
  }

  if (seasonListState === "error") {
    return (
      <div role="alert" className="space-y-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-100">
        <p>Available seasons could not be read. Retry before building fixtures.</p>
        <button
          type="button"
          onClick={onRetrySeasons}
          className="min-h-11 rounded-lg border border-white/15 px-3 underline"
        >
          Retry season list
        </button>
      </div>
    );
  }

  if (!season) {
    if (seasonListState === "ready") {
      return <p role="status" className="text-sm text-muted-foreground">No season is available for this league. Ask an organizer to create one before building fixtures.</p>;
    }
    return <p role="status" className="text-sm text-muted-foreground">Create a season before building fixtures.</p>;
  }

  return (
    <div className="space-y-3">
      {seasons && seasons.length > 0 && onSeasonChange && (
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted-foreground">Season</span>
          <select
            aria-label="Season for fixture schedule"
            value={season.id}
            onChange={(event) => onSeasonChange(event.target.value)}
            disabled={write.isPending || !!preview}
            className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground"
          >
            {seasons.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name} · {option.status.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>
      )}

      {readOnly && (
        <p role="status" className="rounded-xl border border-border bg-background/40 p-3 text-sm text-muted-foreground">
          {season.status === "completed"
            ? "Completed seasons are read-only. Choose an active season to build fixtures."
            : "Archived seasons are read-only."}
        </p>
      )}

      {inputs.isPending && <p role="status" className="text-sm text-muted-foreground">Reading fixture state…</p>}
      {inputs.isError && (
        <div role="alert" className="space-y-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-100">
          <p>Fixture state could not be read. No schedule action is available until it can be verified.</p>
          <button type="button" onClick={() => void inputs.refetch()} className="min-h-11 rounded-lg border border-white/15 px-3 underline">
            Retry fixture state
          </button>
        </div>
      )}

      {inputs.data && inputs.data.teams.length < 2 && !readOnly && (
        <p role="status" className="text-sm text-muted-foreground">No schedule yet. At least two confirmed teams are needed.</p>
      )}

      {notice && (
        <p
          role={notice.kind === "error" ? "alert" : "status"}
          className={`rounded-xl border p-3 text-sm ${
            notice.kind === "error"
              ? "border-rose-500/30 bg-rose-500/10 text-rose-100"
              : notice.kind === "success"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-100"
                : "border-border bg-background/40 text-muted-foreground"
          }`}
        >
          {notice.text}
        </p>
      )}

      {notice?.kind === "error" && !readOnly && (
        <button
          type="button"
          onClick={() => void refreshAfterFailure()}
          disabled={refreshing}
          className="min-h-11 rounded-lg border border-border px-3 text-sm font-medium text-foreground disabled:opacity-50"
        >
          {refreshing ? "Refreshing…" : "Refresh fixture state"}
        </button>
      )}

      {!preview && !inputs.isError && notice?.kind !== "error" && inputs.data && inputs.data.teams.length >= 2 && !readOnly && (
        <button
          type="button"
          onClick={() => void startPreview()}
          disabled={write.isPending || inputs.isFetching}
          className="min-h-11 w-full rounded-xl border border-primary/40 bg-primary/10 px-4 py-2.5 text-sm font-semibold text-primary disabled:opacity-50"
        >
          <span className="inline-flex items-center justify-center gap-2">
            {write.isPending && <Loader2 className="size-4 animate-spin" />}
            <Calendar className="size-4" /> Preview fixture schedule
          </span>
        </button>
      )}

      {preview && (
        <section aria-label="Fixture schedule preview" className="space-y-3 rounded-xl border border-amber-400/30 bg-amber-500/5 p-3">
          <h3 className="text-sm font-semibold text-foreground">Review schedule change</h3>
          <p className="text-sm text-muted-foreground">
            {preview.teams.length} confirmed teams · {preview.teams.length * (preview.teams.length - 1)} new fixtures
          </p>
          <p className="text-sm text-amber-100">
            This replaces every fixture in the season. This cannot be undone. Fixtures with linked
            squad, media, match event or MVP records cannot be replaced until those records are
            reviewed and removed.
            {preview.played_count > 0 && ` It removes ${preview.played_count} recorded result${preview.played_count === 1 ? "" : "s"} and resets the standings.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => write.mutate(preview)}
              disabled={write.isPending}
              className="min-h-11 rounded-lg bg-emerald-400 px-4 py-2 text-sm font-semibold text-emerald-950 disabled:opacity-50"
            >
              {write.isPending ? "Replacing schedule…" : "Confirm replacement"}
            </button>
            <button
              type="button"
              onClick={() => { setPreview(null); setNotice(null); }}
              disabled={write.isPending}
              className="min-h-11 rounded-lg border border-border px-4 py-2 text-sm text-foreground disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </section>
      )}

      {inputs.data && !inputs.isError && notice?.kind !== "error" && inputs.data.teams.length >= 2 && (
        <p className="text-xs text-muted-foreground" aria-live="polite">
          Current snapshot: {inputs.data.played_count} recorded result{inputs.data.played_count === 1 ? "" : "s"} · {inputs.data.teams.length} confirmed teams.
        </p>
      )}
    </div>
  );
}
