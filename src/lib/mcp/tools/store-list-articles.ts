/**
 * Spec 019 FR-019-12 — staff-only article listing.
 *
 * The auto-publish pipeline (publish-effects.server.ts) keeps one article per
 * product in step with product truth. This read-only tool lets staff audit what
 * exists: which product an article is bound to, whether it is still auto-managed
 * (metadata.auto) or has been locked by a hand edit (metadata.auto=false), and
 * where it sits in its lifecycle.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { classifyToolError } from "../_telemetry";

function safeDatabaseError(operation: string, error: unknown) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: `Could not ${operation}.` });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask a store admin to check this operation.";
  return errorResult(`store_list_articles: ${mapped.message} — ${hint}`, mapped.code);
}

function autoFlag(metadata: unknown): boolean | null {
  if (metadata && typeof metadata === "object" && !Array.isArray(metadata)) {
    const v = (metadata as Record<string, unknown>).auto;
    if (typeof v === "boolean") return v;
  }
  return null;
}

export default defineTool({
  name: "store_list_articles",
  title: "List store articles",
  description:
    "Staff only (admin/super_admin/store_manager). Lists store articles with optional filters: product_id, status, sport_slug. Read-only. Returns id, slug, title, status, product_id, metadata.auto, published_at and updated_at.",
  inputSchema: {
    product_id: z.string().uuid().optional(),
    status: z.string().max(40).optional(),
    sport_slug: z.string().max(80).optional(),
    limit: z.number().int().min(1).max(50).default(20),
    offset: z.number().int().min(0).default(0),
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ product_id, status, sport_slug, limit, offset }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);

    const sb = supabaseServiceRole();
    let query = sb
      .from("articles")
      .select("id, slug, title, status, product_id, metadata, published_at, updated_at")
      .order("updated_at", { ascending: false })
      .range(offset, offset + limit - 1);
    if (product_id) query = query.eq("product_id", product_id);
    if (status) query = query.eq("status", status);
    if (sport_slug) query = query.eq("sport_slug", sport_slug);

    const { data, error } = await query;
    if (error) return safeDatabaseError("list articles", error);

    const articles = (data ?? []).map((a) => ({
      id: a.id,
      slug: a.slug,
      title: a.title,
      status: a.status,
      product_id: a.product_id,
      auto: autoFlag(a.metadata),
      published_at: a.published_at,
      updated_at: a.updated_at,
    }));

    return jsonResult({ count: articles.length, limit, offset, articles }, "articles");
  },
});
