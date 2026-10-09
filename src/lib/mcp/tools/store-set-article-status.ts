/**
 * Spec 019 FR-019-12 — staff-only article status change.
 *
 * Lifecycle only. Publishing stamps `published_at` the first time (it is left
 * alone on later transitions so the original publish date survives); moving
 * back to draft or scheduled clears nothing else. Audited.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";

export default defineTool({
  name: "store_set_article_status",
  title: "Set a store article's status",
  description:
    "Staff only (admin/super_admin/store_manager). Sets an article's status to draft, published or scheduled, by id OR slug. Publishing stamps published_at only when it is currently null. Audited. Returns the updated row.",
  inputSchema: {
    id: z.string().uuid().optional(),
    slug: z.string().min(1).max(200).optional(),
    status: z.enum(["draft", "published", "scheduled"]),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ id, slug, status, trace_id }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    if (!id && !slug) return errorResult("Provide either id or slug.", "invalid_input");

    const sb = supabaseServiceRole();
    let readQuery = sb.from("articles").select("id, slug, status, published_at");
    readQuery = id ? readQuery.eq("id", id) : readQuery.eq("slug", slug as string);
    const { data: existing, error: readErr } = await readQuery.maybeSingle();
    if (readErr) return errorResult(readErr.message, "read_failed");
    if (!existing) return errorResult("Article not found", "not_found");

    const patch: Record<string, unknown> = {
      status,
      updated_at: new Date().toISOString(),
    };
    if (status === "published" && !existing.published_at) {
      patch.published_at = new Date().toISOString();
    }

    const { data, error } = await sb
      .from("articles")
      .update(patch as never)
      .eq("id", existing.id)
      .select("id, slug, title, status, product_id, published_at, updated_at")
      .single();
    if (error) return errorResult(error.message, "update_failed");

    try {
      await logAdminMutation(sb, guard.userId, "mcp.store_set_article_status", {
        tool: "store_set_article_status",
        table: "articles",
        traceId: trace_id ?? null,
        patch: { status, published_at: patch.published_at ?? null },
        rowCount: 1,
        extra: { article_id: existing.id, slug: existing.slug, previous_status: existing.status },
      });
    } catch (auditErr) {
      return errorResult(
        `Status updated but audit write failed: ${(auditErr as Error).message}`,
        "audit_failed",
      );
    }

    return jsonResult({ article: data }, "article");
  },
});
