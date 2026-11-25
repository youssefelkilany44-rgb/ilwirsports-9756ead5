/** Admin-only MCP status query for the unattended article publisher. */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";
import { summarizeGscSnapshotEvidence, type GscSnapshotEvidenceRow } from "@/lib/gsc-snapshot-evidence";

export default defineTool({
  name: "admin_article_agent_status",
  title: "Admin: inspect the autonomous article agent",
  description:
    "Read-only ILWIR Article Autopilot operations. Reports actual private daily job receipts, generated/published/blocked product articles, recent Search Console snapshot and setup status. No agent command or publication is triggered, no API keys returned, and no success is claimed for an uninstalled scheduler. Admin or super_admin only.",
  inputSchema: {
    limit: z.number().int().min(1).max(25).default(10),
  },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async ({ limit }, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    const sb = supabaseServiceRole();
    const [runs, articles, gsc, heroes, memory, weekly, productEvents, publicationReceipts, boundReceipts] = await Promise.all([
      sb.from("article_agent_runs")
        .select("id,run_day,kind,status,claimed_at,finished_at,detail")
        .order("claimed_at", { ascending: false }).limit(limit),
      sb.from("articles")
        .select("id,title,slug,status,product_id,updated_at,metadata")
        .contains("metadata", { article_agent: "product" })
        .order("updated_at", { ascending: false }).limit(limit),
      sb.from("gsc_snapshots")
        .select("captured_for,source,clicks,impressions")
        .order("captured_for", { ascending: false }).limit(30),
      sb.from("articles")
        .select("id,slug,title,status,hero_job_status,hero_job_started_at,hero_job_error,hero_url,metadata")
        .in("hero_job_status", ["failed", "processing", "completed"])
        .order("hero_job_started_at", { ascending: false }).limit(limit),
      sb.from("article_agent_memory")
        .select("topic_key,kind,state,last_action,last_reason,keywords,canonical_url,checked_at,next_review_at")
        .order("checked_at", { ascending: false }).limit(limit),
      sb.from("article_agent_weekly_reports")
        .select("week_start,status,attempts,claimed_at,sent_at,detail")
        .order("week_start", { ascending: false }).limit(limit),
      sb.from("article_product_event_receipts" as never)
        .select("event_id,product_id,outcome,consumed_at")
        .order("consumed_at", { ascending: false }).limit(limit),
      sb.from("article_product_publication_receipts")
        .select("id,article_id,product_id,article_slug,canonical_url,published_at,recorded_at,observed_product_updated_at,prior_publication_event_id,source_public_at_receipt,evidence")
        .order("recorded_at", {ascending:false}).limit(limit),
      sb.from("article_product_publication_receipts" as never)
        .select("id,article_id,canonical_url,origin_event_id,product_revision,media_revision,source_fingerprint,public_probe_attempts,public_probe_observed_at,public_probe_evidence")
        .not("source_fingerprint","is",null).order("recorded_at",{ascending:false}).limit(limit),
    ]);
    if (articles.error) return errorResult("Article agent status unavailable: article query failed.", "database_unavailable");
    const gscEvidence = summarizeGscSnapshotEvidence((gsc.data ?? []) as GscSnapshotEvidenceRow[]);
    return jsonResult({
      mode: "automatic_when_eligible",
      checked_at: new Date().toISOString(),
      cron_status: "not_independently_verified",
      ledger_state: runs.error ? "not_installed_or_read_failed" : "readable",
      runs: (runs.data ?? []).map((run) => ({
        id: run.id, day: run.run_day, kind: run.kind, status: run.status,
        claimed_at: run.claimed_at, finished_at: run.finished_at, detail: run.detail,
      })),
      articles: (articles.data ?? []).map((a) => {
        const m = a.metadata && typeof a.metadata === "object" && !Array.isArray(a.metadata)
          ? a.metadata as Record<string, unknown> : {};
        return {
          id: a.id, title: a.title, slug: a.slug, status: a.status,
          source_product_linked: Boolean(a.product_id),
          autopilot_status: m.autopilot_status ?? null,
          blocked_reason: m.autopilot_blockers ?? null,
          last_updated: a.updated_at,
        };
      }),
      product_event_reconciliation: productEvents.error
        ? { state: "unavailable", receipts: [] }
        : { state: "readable", receipts: productEvents.data ?? [],
            note: "These are event-consumption receipts, not proof of article publication or indexing." },
      cms_publication_receipts: publicationReceipts.error
        ? {state:"unavailable",receipts:[]}
        : {state:"readable",receipts:publicationReceipts.data??[],note:"Committed CMS transitions; prior event is an observation, not causal proof. Verify public HTTP and Search Console separately."},
      bound_publication_evidence: boundReceipts.error ? {state:"unavailable",receipts:[]} : {state:"readable",receipts:boundReceipts.data??[],note:"Origin event and source revisions bind the CMS transition; public HTTP and sitemap observations are separate, and do not establish Google indexing."},
      hero_monitoring: heroes.error ? { state: "unavailable", jobs: [] } : {
        state: "available",
        jobs: (heroes.data ?? []).map((a) => ({
          id: a.id, slug: a.slug, status: a.hero_job_status, article_status: a.status,
          has_hero: Boolean(a.hero_url), started_at: a.hero_job_started_at,
          error: a.hero_job_error,
          source: a.metadata && typeof a.metadata === "object" && !Array.isArray(a.metadata)
            ? (a.metadata as Record<string, unknown>).hero_source ?? null : null,
        })),
      },
      planning_memory: memory.error ? { state: "unavailable", topics: [] } : {
        state: "available",
        topics: (memory.data ?? []).map((item) => ({
          topic_key: item.topic_key, kind: item.kind, state: item.state,
          action: item.last_action, reason: item.last_reason,
          keywords: item.keywords, next_review_at: item.next_review_at,
          canonical_url: item.canonical_url, observed_at: item.checked_at,
        })),
      },
      weekly_admin_reports: weekly.error ? { state: "unavailable", receipts: [] } : {
        state: "available",
        receipts: (weekly.data ?? []).map((item) => ({
          week_start: item.week_start, status: item.status, attempts: item.attempts,
          provider_accepted_at: item.sent_at, reason: item.detail,
        })),
      },
      search_console: gsc.error ? { state: "unavailable" } : gscEvidence.observed
        ? { state: "snapshot", captured_for: gscEvidence.observed.captured_for,
            source: gscEvidence.observed.source, clicks: gscEvidence.observed.clicks,
            impressions: gscEvidence.observed.impressions,
            latest_saved_for: gscEvidence.latestSavedFor,
            newer_zero_only_rows: gscEvidence.newerZeroOnlyRows,
            observation_basis: gscEvidence.observationBasis,
            note: "Last observed positive impressions; later 0/0 historical snapshots are not proof of finalized zero traffic." }
        : { state: "no_observed_traffic", latest_saved_for: gscEvidence.latestSavedFor,
            newer_zero_only_rows: gscEvidence.newerZeroOnlyRows },
    });
  },
});
