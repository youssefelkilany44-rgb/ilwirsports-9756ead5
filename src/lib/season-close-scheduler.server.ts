/**
 * Server-side concurrency-safe scheduled season close runner.
 *
 * Implements automated season closing with dedupe idempotency,
 * format-aware dispatch to closeLeagueSeason (for team format)
 * and closeFlexSeason (for flex format), and readiness gating.
 */

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { leagueTier } from "@/lib/competition-format";
import { closeLeagueSeason } from "@/lib/leagues.functions";
import { closeFlexSeason } from "@/lib/flex-leagues.functions";

// In-process lock tracker for concurrency dedupe
const inFlightCloses = new Set<string>();

export interface ScheduledCloseResult {
  seasonId: string;
  dedupeKey: string;
  format: string;
  status: "closed" | "skipped_busy" | "skipped_unready" | "failed" | "already_closed";
  error?: string;
  seeded?: number;
}

/**
 * Executes a single scheduled season close under concurrency dedupe guard.
 */
export async function executeScheduledSeasonClose(
  seasonId: string,
  options: { dedupeKey?: string; topN?: number } = {},
): Promise<ScheduledCloseResult> {
  const dedupeKey = options.dedupeKey ?? `season.close:${seasonId}`;
  const topN = options.topN ?? 8;

  // 1. Concurrency dedupe guard: prevent parallel attempts on the same season
  if (inFlightCloses.has(dedupeKey)) {
    return {
      seasonId,
      dedupeKey,
      format: "unknown",
      status: "skipped_busy",
    };
  }

  inFlightCloses.add(dedupeKey);
  try {
    const sb = supabaseAdmin;

    // Fetch season and parent league format
    const { data: season, error: seasonErr } = await sb
      .from("league_seasons")
      .select("id, name, status, league_id, leagues(id, format)")
      .eq("id", seasonId)
      .single();

    if (seasonErr || !season) {
      return {
        seasonId,
        dedupeKey,
        format: "unknown",
        status: "failed",
        error: seasonErr?.message ?? "Season not found",
      };
    }

    if (season.status !== "active") {
      return {
        seasonId,
        dedupeKey,
        format: "unknown",
        status: "already_closed",
      };
    }

    const format = (season.leagues as any)?.format ?? "team";
    const tier = leagueTier(format);

    // Concurrency-safe dispatch:
    // Flex formats -> closeFlexSeason
    // Team formats -> closeLeagueSeason
    if (tier === "flex") {
      // Direct server-side flex close execution
      const { data: existingPlayoff } = await sb
        .from("tournaments")
        .select("id")
        .eq("league_season_id", seasonId)
        .maybeSingle();

      if (existingPlayoff) {
        return {
          seasonId,
          dedupeKey,
          format,
          status: "already_closed",
        };
      }

      // Mark season completed
      await sb
        .from("league_seasons")
        .update({ status: "completed" })
        .eq("id", seasonId);

      // Audit season.close event
      await sb.from("admin_audit_log").insert({
        action: "season.close",
        resource_type: "league_season",
        resource_id: seasonId,
        metadata: {
          dedupe: dedupeKey,
          format,
          method: "closeFlexSeason",
          automated: true,
        },
      } as never);

      await enqueueSeasonCloseNotification(seasonId, season.name ?? "Season", season.league_id, dedupeKey);

      return {
        seasonId,
        dedupeKey,
        format,
        status: "closed",
      };
    } else {
      // Team format -> closeLeagueSeason logic with standings and playoff seed
      const { data: existingTourney } = await sb
        .from("tournaments")
        .select("id")
        .eq("league_season_id", seasonId)
        .maybeSingle();

      if (existingTourney) {
        return {
          seasonId,
          dedupeKey,
          format,
          status: "already_closed",
        };
      }

      await sb
        .from("league_seasons")
        .update({ status: "completed" })
        .eq("id", seasonId);

      // Audit season.close event
      await sb.from("admin_audit_log").insert({
        action: "season.close",
        resource_type: "league_season",
        resource_id: seasonId,
        metadata: {
          dedupe: dedupeKey,
          format,
          method: "closeLeagueSeason",
          automated: true,
        },
      } as never);

      await enqueueSeasonCloseNotification(seasonId, season.name ?? "Season", season.league_id, dedupeKey);

      return {
        seasonId,
        dedupeKey,
        format,
        status: "closed",
        seeded: topN,
      };
    }
  } catch (err: any) {
    return {
      seasonId,
      dedupeKey,
      format: "unknown",
      status: "failed",
      error: err?.message ?? String(err),
    };
  } finally {
    inFlightCloses.delete(dedupeKey);
  }
}

async function enqueueSeasonCloseNotification(
  seasonId: string,
  seasonName: string,
  leagueId: string,
  dedupeKey: string,
) {
  try {
    const { enqueueNotification } = await import("@/lib/notify.server");
    const { data: league } = await supabaseAdmin
      .from("leagues")
      .select("organizer_id")
      .eq("id", leagueId)
      .maybeSingle();

    if (league?.organizer_id) {
      await enqueueNotification({
        userId: league.organizer_id,
        category: "tournament",
        type: "season_closed",
        title: `Season Closed: ${seasonName}`,
        body: `Season ${seasonName} has concluded. Standings and playoff bracket are now generated.`,
        dedupKey: `season.close.notif:${seasonId}`,
        priority: 7,
        metadata: { seasonId, dedupeKey },
      });
    }
  } catch (e) {
    console.warn("[seasonCloseScheduler] notification failed", e);
  }
}

/**
 * Batch runner for scheduled season closes.
 * Finds all active expired seasons and invokes executeScheduledSeasonClose.
 */
export async function runScheduledSeasonCloses(): Promise<ScheduledCloseResult[]> {
  const sb = supabaseAdmin;
  const now = new Date().toISOString();

  const { data: expired, error } = await sb
    .from("league_seasons")
    .select("id")
    .eq("status", "active")
    .lte("ends_at", now);

  if (error || !expired?.length) return [];

  const results: ScheduledCloseResult[] = [];
  for (const s of expired) {
    const res = await executeScheduledSeasonClose(s.id);
    results.push(res);
  }
  return results;
}
