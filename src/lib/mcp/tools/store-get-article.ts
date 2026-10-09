/**
 * Spec 019 FR-019-12 — staff-only single-article read.
 *
 * Accepts either the article id or its slug. Returns the full row (body_md,
 * seo_title, meta_description, faq, metadata) so staff can review exactly what
 * the publish pipeline produced before editing it.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";

const ARTICLE_COLUMNS =
  "id, slug, title, excerpt, body_md, status, product_id, sport_slug, city, country_code, seo_title, meta_description, faq, metadata, featured, hero_url, hero_job_status, published_at, created_at, updated_at";

export default defineTool({
  name: "store_get_article",
  title: "Get a store article",
  description:
    "Staff only (admin/super_admin/store_manager). Fetches one article by id OR slug and returns the full row including body_md, seo_title, meta_description, faq and metadata. Read-only.",
  inputSchema: {
    id: z.string().uuid().optional(),
    slug: z.string().min(1).max(200).optional(),
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ id, slug }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    if (!id && !slug) return errorResult("Provide either id or slug.", "invalid_input");

    const sb = supabaseServiceRole();
    let query = sb.from("articles").select(ARTICLE_COLUMNS);
    query = id ? query.eq("id", id) : query.eq("slug", slug as string);
    const { data, error } = await query.maybeSingle();
    if (error) return errorResult(error.message, "read_failed");
    if (!data) return errorResult("Article not found", "not_found");

    return jsonResult({ article: data }, "article");
  },
});
