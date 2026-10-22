/**
 * Spec 019 FR-019-12 — staff-only article edit.
 *
 * ANY edit through this tool sets `metadata.auto = false`. That flag is the
 * lock the publish pipeline reads: `onProductPublished` skips upserting an
 * article whose `metadata.auto === false`, so once the owner edits the copy by
 * hand the auto-generator will never overwrite it. `updated_at` is bumped.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { classifyToolError } from "../_telemetry";

function safeDatabaseError(operation: string, error: unknown) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: `Could not ${operation}.` });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask a store admin to check this operation.";
  return errorResult(`store_update_article: ${mapped.message} — ${hint}`, mapped.code);
}

function asObject(metadata: unknown): Record<string, unknown> {
  if (metadata && typeof metadata === "object" && !Array.isArray(metadata)) {
    return { ...(metadata as Record<string, unknown>) };
  }
  return {};
}

const faqSchema = z.array(z.object({ q: z.string(), a: z.string() }));

export default defineTool({
  name: "store_update_article",
  title: "Edit a store article",
  description:
    "Staff only (admin/super_admin/store_manager). Edits an article by id OR slug. Any edit sets metadata.auto=false so the auto-publish pipeline will not overwrite the owner's copy, and bumps updated_at. Audited. Returns the updated row.",
  inputSchema: {
    id: z.string().uuid().optional(),
    slug: z.string().min(1).max(200).optional(),
    title: z.string().min(1).max(300).optional(),
    body_md: z.string().max(200_000).optional(),
    excerpt: z.string().max(600).optional().nullable(),
    seo_title: z.string().max(120).optional().nullable(),
    meta_description: z.string().max(400).optional().nullable(),
    faq: faqSchema.optional(),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const { id, slug, trace_id, ...fields } = input;
    if (!id && !slug) return errorResult("Provide either id or slug.", "invalid_input");

    const sb = supabaseServiceRole();
    let readQuery = sb.from("articles").select("id, slug, metadata");
    readQuery = id ? readQuery.eq("id", id) : readQuery.eq("slug", slug as string);
    const { data: existing, error: readErr } = await readQuery.maybeSingle();
    if (readErr) return safeDatabaseError("read the article", readErr);
    if (!existing) return errorResult("Article not found", "not_found");

    const patch: Record<string, unknown> = { ...fields, updated_at: new Date().toISOString() };
    // Drop undefined keys so we never blank a column the caller omitted.
    for (const key of Object.keys(patch)) {
      if (patch[key] === undefined) delete patch[key];
    }
    patch.metadata = { ...asObject(existing.metadata), auto: false };

    const { data, error } = await sb
      .from("articles")
      .update(patch as never)
      .eq("id", existing.id)
      .select(
        "id, slug, title, excerpt, body_md, status, product_id, seo_title, meta_description, faq, metadata, published_at, updated_at",
      )
      .single();
    if (error) return safeDatabaseError("update the article", error);

    try {
      await logAdminMutation(sb, guard.userId, "mcp.store_update_article", {
        tool: "store_update_article",
        table: "articles",
        traceId: trace_id ?? null,
        patch: Object.keys(fields),
        rowCount: 1,
        extra: { article_id: existing.id, slug: existing.slug, auto_locked: true },
      });
    } catch {
      return errorResult(
        "store_update_article: The article changed, but the audit entry could not be verified. — Ask a store admin to check the audit log before retrying.",
        "audit_failed",
      );
    }

    return jsonResult({ article: data, auto_locked: true }, "article");
  },
});
