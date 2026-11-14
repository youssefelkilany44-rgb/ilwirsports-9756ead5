/** Read-only MCP control-plane entrypoint for article categories and lifecycle.
 * Existing write tools remain authoritative and keep their confirmations.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";
import { ILWIR_ARTICLE_CATEGORIES, summarizeEditorialCatalog } from "@/lib/article-editorial-categories";
import { SPORTS } from "@/lib/seo-taxonomy";
import { summarizeGscSnapshotEvidence, type GscSnapshotEvidenceRow } from "@/lib/gsc-snapshot-evidence";

export default defineTool({
  name: "admin_article_editorial_overview",
  title: "Admin: article categories, inventory, hero and publishing workflow",
  description:
    "Admin or super_admin only. Read-only authoritative inventory of ILWIR journal categories (Session stories, Store & kits, Guides & tips), article status and hero generation states, current Search Console data freshness, and the exact MCP tool sequence for creating, editing, auto-fixing, publishing or unpublishing articles. Use before writing from ChatGPT, Gemini or another MCP client. Article creation, generated hero images, SEO and publishing are separate operations: existing write tools require their own role checks and explicit confirmation; this overview never publishes, changes copy, guarantees Google indexing or fabricates analytics.",
  inputSchema: {
    limit: z.number().int().min(1).max(50).default(15),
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
    const [catalog, gsc] = await Promise.all([
      sb.from("articles")
        .select("id, slug, title, session_id, product_id, status, hero_job_status, hero_url, published_at, updated_at", { count: "exact" })
        .order("updated_at", { ascending: false }).range(0, 499),
      sb.from("gsc_snapshots").select("captured_for,source,clicks,impressions")
        .order("captured_for", { ascending: false }).limit(30),
    ]);
    if (catalog.error) return errorResult("Could not read the editorial inventory.", "database_unavailable");
    const gscEvidence = summarizeGscSnapshotEvidence((gsc.data ?? []) as GscSnapshotEvidenceRow[]);
    const rows = catalog.data ?? [];
    const totalCount = catalog.count ?? rows.length;
    const summary = summarizeEditorialCatalog(rows);
    return jsonResult({
      counted_at: new Date().toISOString(),
      article_count: totalCount,
      summaries_complete: rows.length >= totalCount,
      category_counts: summary.categories,
      status_counts: summary.statuses,
      hero_status_counts: summary.heroJobs,
      categories: ILWIR_ARTICLE_CATEGORIES,
      available_sport_filters: SPORTS.map(({ slug, name }) => ({ slug, name })),
      recent_articles: rows.slice(0, limit).map((a) => ({
        id: a.id, slug: a.slug, title: a.title,
        category: a.session_id ? "session" : a.product_id ? "store" : "guide",
        status: a.status, published_at: a.published_at,
        hero: { state: a.hero_job_status ?? "idle", present: Boolean(a.hero_url) },
        updated_at: a.updated_at,
      })),
      search_console: gsc.error ? { state: "unavailable" }
        : gscEvidence.observed ? { state: "snapshot",
            captured_for: gscEvidence.observed.captured_for, source: gscEvidence.observed.source,
            clicks: gscEvidence.observed.clicks, impressions: gscEvidence.observed.impressions,
            latest_saved_for: gscEvidence.latestSavedFor,
            newer_zero_only_rows: gscEvidence.newerZeroOnlyRows,
            observation_basis: gscEvidence.observationBasis }
          : { state: "no_observed_traffic", latest_saved_for: gscEvidence.latestSavedFor },
      existing_mcp_commands: {
        discover: ["admin_article_editorial_overview", "store_list_articles", "store_get_article"],
        plan: ["admin_article_agent_plan", "admin_article_agent_status"],
        create: "store_create_article (preview then confirm; draft or eligible scheduled publication)",
        edit: "store_update_article (owner copy protected from automatic overwrites)",
        publish_or_unpublish: "store_set_article_status (readiness gate, preview then confirm for publication)",
        delete: "store_delete_article (preview then confirm)",
        session_story: "admin_regenerate_session_article (preview then confirm; verified facts only)",
        seo: ["seo_route_audit", "site_adsense_readiness", "admin_article_agent_status"],
        hero_generation: "admin_article_generate_hero (admin-only status, or preview then single-use confirmation for one paid image on a draft/scheduled article)",
      },
      safety: {
        authorship: "Never rewrite author-protected text without a requested edit",
        publishing: "No publish based on invented facts or SEO scores",
        indexing: "Sitemaps, GSC monitoring and indexing reports do not guarantee Google indexing",
        analytics: "Google Analytics is not exposed by this MCP; use only a separately authenticated GA connector",
      },
    });
  },
});
