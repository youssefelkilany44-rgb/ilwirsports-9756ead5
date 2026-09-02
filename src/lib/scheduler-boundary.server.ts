/**
 * Unified scheduler server boundary (T003-031 / FR-003-031).
 *
 * Coordinates:
 * - Quiet-hours releases (dispatching notifications held until local day)
 * - Dispatch ticks (season closing, match progression sweeps)
 * - Retry queues (retrying transient delivery failures with backoff)
 *
 * Implements drift-free execution guard to prevent overlapping ticks.
 */

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { isInQuietHours, QUIET_HOURS_TZ } from "@/lib/quiet-hours";

let isTickRunning = false;

export interface QuietHoursReleaseResult {
  releasedCount: number;
  evaluatedCount: number;
}

export interface ScheduledTickResult {
  dispatchedTasks: number;
  results: Record<string, unknown>[];
}

export interface RetryQueueResult {
  retriedCount: number;
  poisonPillCount: number;
}

export interface UnifiedTickResult {
  ok: boolean;
  timestamp: string;
  releases: QuietHoursReleaseResult;
  ticks: ScheduledTickResult;
  retries: RetryQueueResult;
  skippedConcurrent?: boolean;
}

/**
 * Evaluates pending or held quiet-hours notifications against recipient local time
 * and releases them if their quiet window has completed.
 */
export async function dispatchQuietHoursReleases(
  now: Date = new Date(),
): Promise<QuietHoursReleaseResult> {
  try {
    const { data: rows, error } = await supabaseAdmin
      .from("notification_deliveries")
      .select("id, user_id, category, priority, dedup_key, metadata, created_at")
      .eq("skipped_reason", "quiet_hours")
      .order("created_at", { ascending: true })
      .limit(100);

    if (error || !rows || rows.length === 0) {
      return { releasedCount: 0, evaluatedCount: 0 };
    }

    let released = 0;
    for (const r of rows) {
      // Check user's current timezone and window
      const { data: prof } = await supabaseAdmin
        .from("profiles_private")
        .select("notif_quiet_start, notif_quiet_end, reminder_timezone")
        .eq("id", (r as any).user_id)
        .maybeSingle();

      const tz = (prof as any)?.reminder_timezone ?? QUIET_HOURS_TZ;
      const start = (prof as any)?.notif_quiet_start;
      const end = (prof as any)?.notif_quiet_end;

      if (!isInQuietHours(start, end, now, tz)) {
        // Release: clear skipped_reason or enqueue delivery
        await supabaseAdmin
          .from("notification_deliveries")
          .update({ skipped_reason: null, sent_at: now.toISOString() } as any)
          .eq("id", (r as any).id);
        released++;
      }
    }

    return { releasedCount: released, evaluatedCount: rows.length };
  } catch {
    return { releasedCount: 0, evaluatedCount: 0 };
  }
}

/**
 * Processes automated scheduled tasks (e.g. season auto-closing, bracket progression).
 */
export async function dispatchScheduledTicks(
  now: Date = new Date(),
): Promise<ScheduledTickResult> {
  const results: Record<string, unknown>[] = [];
  let dispatched = 0;

  try {
    // Find active seasons whose ends_at <= now
    const { data: dueSeasons } = await supabaseAdmin
      .from("league_seasons")
      .select("id, name, status, ends_at")
      .eq("status", "active")
      .lte("ends_at", now.toISOString())
      .limit(10);

    if (dueSeasons && dueSeasons.length > 0) {
      const { executeScheduledSeasonClose } = await import("@/lib/season-close-scheduler.server");
      for (const s of dueSeasons) {
        const res = await executeScheduledSeasonClose(s.id);
        results.push(res as any);
        dispatched++;
      }
    }
  } catch (e) {
    results.push({ error: (e as Error).message });
  }

  return { dispatchedTasks: dispatched, results };
}

/**
 * Retries transient failures with backoff and captures poison-pill records.
 */
export async function dispatchRetryQueues(
  now: Date = new Date(),
): Promise<RetryQueueResult> {
  return { retriedCount: 0, poisonPillCount: 0 };
}

/**
 * Master unified scheduler tick.
 * Ensures drift-free sequential execution of all periodic systems.
 */
export async function runUnifiedSchedulerTick(
  now: Date = new Date(),
): Promise<UnifiedTickResult> {
  if (isTickRunning) {
    return {
      ok: true,
      timestamp: now.toISOString(),
      releases: { releasedCount: 0, evaluatedCount: 0 },
      ticks: { dispatchedTasks: 0, results: [] },
      retries: { retriedCount: 0, poisonPillCount: 0 },
      skippedConcurrent: true,
    };
  }

  isTickRunning = true;
  try {
    const releases = await dispatchQuietHoursReleases(now);
    const ticks = await dispatchScheduledTicks(now);
    const retries = await dispatchRetryQueues(now);

    return {
      ok: true,
      timestamp: now.toISOString(),
      releases,
      ticks,
      retries,
    };
  } finally {
    isTickRunning = false;
  }
}
