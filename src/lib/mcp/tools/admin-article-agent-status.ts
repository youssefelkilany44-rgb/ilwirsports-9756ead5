/** Admin-only MCP status query for the unattended article publisher. */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";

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
    const [runs, articles, gsc, heroes] = await Promise.all([
      sb.from("article_agent_runs")
        .select("id,run_day,kind,status,claimed_at,finished_at,detail")
        .order("claimed_at", { ascending: false }).limit(limit),
      sb.from("articles")
        .select("id,title,slug,status,product_id,updated_at,metadata")
        .contains("metadata", { article_agent: "product" })
        .order("updated_at", { ascending: false }).limit(limit),
      sb.from("gsc_snapshots")
        .select("captured_for,source,clicks,impressions")
        .order("captured_for", { ascending: false }).limit(1).maybeSingle(),
      sb.from("articles")
        .select("id,slug,title,status,hero_job_status,hero_job_started_at,hero_job_error,hero_url,metadata")
        .in("hero_job_status", ["failed", "processing", "completed"])
        .order("hero_job_started_at", { ascending: false }).limit(limit),
    ]);
    if (articles.error) return errorResult("Article agent status unavailable: article query failed.", "database_unavailable");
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
      search_console: gsc.error ? { state: "unavailable" } : gsc.data
        ? { state: "snapshot", captured_for: gsc.data.captured_for, source: gsc.data.source,
            clicks: gsc.data.clicks, impressions: gsc.data.impressions }
        : { state: "no_snapshot" },
    });
  },
});
