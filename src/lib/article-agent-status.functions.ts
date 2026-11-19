/** Admin-only, read-only view of the autonomous article publisher. */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertAdmin } from "@/lib/require-admin.server";
import { summarizeGscSnapshotEvidence, type GscSnapshotEvidenceRow } from "@/lib/gsc-snapshot-evidence";
import { reconcileEditorialIndexEvidence, type ArticleEvidenceRow, type InspectionEvidenceRow } from "@/lib/seo-editorial-evidence-policy";
import { malaysiaDate } from "@/lib/article-agent-budget.server";
import { summarizeHubDayReceipts, editorialLimitForHealth, type HubRunReceipt } from "@/lib/article-run-evidence-policy";

export const getArticleAgentStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin((context as { userId: string }).userId);
    const [runs, recent, signals, heroJobs, manualDrafts, memory, weekly, indexInspections, articleInventory, completeInspections, todayHubRuns] = await Promise.all([
      supabaseAdmin.from("article_agent_runs" as never)
        .select("id,run_day,kind,status,claimed_at,finished_at,detail")
        .order("claimed_at", { ascending: false }).limit(24),
      supabaseAdmin.from("articles")
        .select("id,slug,title,status,updated_at,metadata,product_id")
        .contains("metadata", { article_agent: "product" })
        .order("updated_at", { ascending: false }).limit(20),
      supabaseAdmin.from("gsc_snapshots")
        .select("captured_for,clicks,impressions,source")
        .order("captured_for", { ascending: false }).limit(30),
      supabaseAdmin.from("articles")
        .select("id,slug,title,status,hero_job_status,hero_job_started_at,hero_job_error,hero_url,metadata")
        .in("hero_job_status", ["failed", "processing", "completed"])
        .order("hero_job_started_at", { ascending: false }).limit(30),
      supabaseAdmin.from("articles")
        .select("id,title,slug,metadata,product_id,updated_at")
        .eq("status", "draft")
        .not("product_id", "is", null)
        .order("updated_at", { ascending: false }).limit(40),
      supabaseAdmin.from("article_agent_memory" as never)
        .select("topic_key,kind,state,last_action,last_reason,keywords,canonical_url,checked_at,next_review_at")
        .order("checked_at", { ascending: false }).limit(25),
      supabaseAdmin.from("article_agent_weekly_reports" as never)
        .select("id,week_start,status,attempts,claimed_at,sent_at,detail")
        .order("week_start", { ascending: false }).limit(8),
      supabaseAdmin.from("seo_index_inspections" as never)
        .select("url,verdict,coverage_state,inspected_at,google_canonical,user_canonical")
        .order("inspected_at", { ascending: false }).limit(32),
      // Separate COMPLETE article-only denominator from the mixed-site 32-row
      // panel. An error or pagination cap means unavailable, never zero indexed.
      supabaseAdmin.from("articles")
        .select("slug,status,metadata", { count: "exact" })
        .eq("status", "published").order("slug").limit(5000),
      supabaseAdmin.from("seo_index_inspections" as never)
        .select("url,verdict,coverage_state,inspected_at,google_canonical,user_canonical,robots_txt_state", { count: "exact" })
        .order("inspected_at", { ascending: false }).limit(5000),
      supabaseAdmin.from("article_agent_runs" as never)
        .select("run_day,kind,status,detail", { count: "exact" })
        .eq("kind", "hub").eq("run_day", malaysiaDate())
        .order("claimed_at", { ascending: false }).limit(11),
    ]);
    const gscEvidence = summarizeGscSnapshotEvidence((signals.data ?? []) as GscSnapshotEvidenceRow[]);
    const editorialCoverageAvailable = !articleInventory.error && !completeInspections.error
      && typeof articleInventory.count === "number"
      && typeof completeInspections.count === "number"
      && articleInventory.count === (articleInventory.data ?? []).length
      && completeInspections.count === (completeInspections.data ?? []).length;
    const editorialIndexEvidence = editorialCoverageAvailable
      ? reconcileEditorialIndexEvidence(
          (articleInventory.data ?? []) as ArticleEvidenceRow[],
          (completeInspections.data ?? []) as InspectionEvidenceRow[],
        )
      : null;
    const hubDayLedgerAvailable = !todayHubRuns.error && typeof todayHubRuns.count === "number"
      && todayHubRuns.count === (todayHubRuns.data ?? []).length;
    const hubToday = hubDayLedgerAvailable
      ? summarizeHubDayReceipts(malaysiaDate(),
          (todayHubRuns.data ?? []) as HubRunReceipt[],
          editorialLimitForHealth(process.env.ILWIR_AGENT_EDITORIAL_DAILY_LIMIT))
      : null;
    return {
      ledgerAvailable: !runs.error,
      ledgerError: runs.error ? "Agent ledger is not installed or unavailable." : null,
      // A table read alone cannot prove the deployed pg_cron job is active.
      schedulerVerified: false,
      runs: (runs.data ?? []) as Array<{
        id: string; run_day: string; kind: string; status: string;
        claimed_at: string; finished_at: string | null; detail: string | null;
      }>,
      articles: (recent.data ?? []).map((r) => {
        const meta = (r.metadata && typeof r.metadata === "object" && !Array.isArray(r.metadata))
          ? r.metadata as Record<string, unknown> : {};
        return {
          id: r.id, slug: r.slug, title: r.title, status: r.status, updated_at: r.updated_at,
          autopilot_status: typeof meta.autopilot_status === "string" ? meta.autopilot_status : null,
          sourceLinked: Boolean(r.product_id),
        };
      }),
      // Read-only observations of older product drafts. The hourly worker may
      // revise those drafts only after preserving their private original.
      manualDraftMonitoringAvailable: !manualDrafts.error,
      manualDrafts: (manualDrafts.data ?? []).flatMap((draft) => {
        const m = draft.metadata && typeof draft.metadata === "object" && !Array.isArray(draft.metadata)
          ? draft.metadata as Record<string, unknown> : {};
        if (m.auto === true && m.article_agent === "product" && m.manual_lock !== true) return [];
        return [{
          id: draft.id, title: draft.title, slug: draft.slug,
          reason: m.manual_lock === true ? "Editor lock protects this draft"
            : "Eligible for source-backed autonomous correction after a private backup, if all source and readiness gates pass",
        }];
      }).slice(0, 20),
      heroMonitoringAvailable: !heroJobs.error,
      heroJobs: (heroJobs.data ?? []).map((a) => {
        const m = a.metadata && typeof a.metadata === "object" && !Array.isArray(a.metadata)
          ? a.metadata as Record<string, unknown> : {};
        return {
          id: a.id, slug: a.slug, title: a.title, articleStatus: a.status,
          status: a.hero_job_status ?? "idle", startedAt: a.hero_job_started_at,
          error: a.hero_job_error, hasHero: Boolean(a.hero_url),
          source: typeof m.hero_source === "string" ? m.hero_source : null,
          attempts: Number(m.hero_auto_attempts ?? 0),
        };
      }),
      memoryAvailable: !memory.error,
      memory: (memory.data ?? []) as Array<{
        topic_key: string; kind: string; state: string; last_action: string;
        last_reason: string | null; keywords: string[] | null; canonical_url: string | null;
        checked_at: string; next_review_at: string | null;
      }>,
      weeklyReportsAvailable: !weekly.error,
      weeklyReports: (weekly.data ?? []) as Array<{
        id: string; week_start: string; status: string; attempts: number;
        claimed_at: string; sent_at: string | null; detail: string | null;
      }>,
      gsc: gscEvidence.observed,
      gscEvidence: {
        latestSavedFor: gscEvidence.latestSavedFor,
        newerZeroOnlyRows: gscEvidence.newerZeroOnlyRows,
        observationBasis: gscEvidence.observationBasis,
        readAvailable: !signals.error,
      },
      editorialCoverageAvailable,
      editorialIndexEvidence,
      hubDayLedgerAvailable,
      hubToday,
      indexMonitorAvailable: !indexInspections.error,
      indexObservations: (indexInspections.data ?? []) as Array<{
        url: string; verdict: string; coverage_state: string | null;
        inspected_at: string; google_canonical: string | null; user_canonical: string | null;
      }>,
      checkedAt: new Date().toISOString(),
    };
  });
