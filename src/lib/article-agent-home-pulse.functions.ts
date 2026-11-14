/**
 * Spec036 A52: admin-only, read-only daily article operations summary.
 * Shows evidence from real DB receipts. No publishing, AI generation,
 * Search Console API calls or consent-changing side effects.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertAdmin } from "@/lib/require-admin.server";
import { summarizeGscSnapshotEvidence, type GscSnapshotEvidenceRow } from "@/lib/gsc-snapshot-evidence";

const DAY_MS = 86_400_000;
const MYT_OFFSET = 8 * 60 * 60 * 1000;

export function articlePulseDayWindow(now: number) {
  const localDay = new Date(now + MYT_OFFSET);
  const dateMYT = localDay.toISOString().slice(0, 10);
  const startEpoch = Math.floor((now + MYT_OFFSET) / DAY_MS) * DAY_MS - MYT_OFFSET;
  return {
    dateMYT,
    start: new Date(startEpoch).toISOString(),
    end: new Date(startEpoch + DAY_MS).toISOString(),
  };
}

export type PulseRead<T> = { ok: true; value: T } | { ok: false };
export type ArticleRunStats = {
  total: number;
  truncated: boolean;
  completed: number;
  failed: number;
  skipped: number;
  other: number;
  latestClaimedAt: string | null;
};
export type GscBrief = {
  capturedFor: string;
  clicks: number;
  impressions: number;
  source: string;
  latestSavedFor: string | null;
  newerZeroOnlyRows: number;
  observationBasis: "nonzero_impressions";
} | null;
export type HomeArticleAgentPulse = {
  dayMYT: string;
  published: PulseRead<number>;
  runs: PulseRead<ArticleRunStats>;
  gsc: PulseRead<GscBrief>;
  schedulerVerified: false;
  checkedAt: string;
};

async function readSection<T>(read: () => Promise<T>): Promise<PulseRead<T>> {
  try {
    return { ok: true, value: await read() };
  } catch {
    return { ok: false };
  }
}

export const getHomeArticleAgentPulse = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<HomeArticleAgentPulse> => {
    // No database reads until authenticated admin role is checked.
    await assertAdmin((context as { userId: string }).userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = Date.now();
    const { dateMYT, start, end } = articlePulseDayWindow(now);

    const [published, runs, gsc] = await Promise.all([
      readSection<number>(async () => {
        const { count, error } = await supabaseAdmin
          .from("articles")
          .select("id", { count: "exact", head: true })
          .eq("status", "published")
          .gte("published_at", start)
          .lt("published_at", end);
        if (error || count === null) throw error ?? new Error("Published count unavailable");
        return count;
      }),
      readSection<ArticleRunStats>(async () => {
        const { data, error } = await supabaseAdmin
          .from("article_agent_runs" as never)
          .select("kind,status,claimed_at")
          .eq("run_day", dateMYT)
          .order("claimed_at", { ascending: false })
          .limit(100);
        if (error) throw error;
        const rows = (data ?? []) as Array<{
          kind: string;
          status: string;
          claimed_at: string;
        }>;
        return {
          total: rows.length,
          truncated: rows.length >= 100,
          completed: rows.filter((row) => row.status === "completed").length,
          failed: rows.filter((row) => row.status === "failed").length,
          skipped: rows.filter((row) => row.status === "skipped").length,
          other: rows.filter((row) => !["completed", "failed", "skipped"].includes(row.status))
            .length,
          latestClaimedAt: rows[0]?.claimed_at ?? null,
        };
      }),
      readSection<GscBrief>(async () => {
        const { data, error } = await supabaseAdmin
          .from("gsc_snapshots")
          .select("captured_for,clicks,impressions,source")
          .order("captured_for", { ascending: false })
          .limit(30);
        if (error) throw error;
        const evidence = summarizeGscSnapshotEvidence((data ?? []) as GscSnapshotEvidenceRow[]);
        return evidence.observed
          ? {
              capturedFor: evidence.observed.captured_for,
              clicks: Number(evidence.observed.clicks),
              impressions: Number(evidence.observed.impressions),
              source: evidence.observed.source ?? "unknown",
              latestSavedFor: evidence.latestSavedFor,
              newerZeroOnlyRows: evidence.newerZeroOnlyRows,
              observationBasis: "nonzero_impressions" as const,
            }
          : null;
      }),
    ]);

    return {
      dayMYT: dateMYT,
      published,
      runs,
      gsc,
      // Table reads alone are not proof that pg_cron is installed or active.
      schedulerVerified: false,
      checkedAt: new Date(now).toISOString(),
    };
  });
