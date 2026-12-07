import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { withAuditOutcome } from "./_safe-store-error";
import { classifyToolError } from "../_telemetry";
import { slugForDuplicate } from "@/lib/product-lifecycle";

function safeDatabaseError(operation: string, error: unknown) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: `Could not ${operation}.` });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask a store admin to check this operation.";
  return errorResult(`store_duplicate_product: ${mapped.message} — ${hint}`, mapped.code);
}

/**
 * Store future-proof Phase 1 (PR C): the admin duplicate action
 * (admin.functions.ts duplicateProduct) as an MCP tool. Same behaviour:
 * copies the product row only, forces draft visibility through the product
 * authority, resolves a unique "<slug>-copy" slug, and audits the write.
 * Variants, images and orders are intentionally not copied — the admin
 * duplicate does not copy them either.
 */
export default defineTool({
  name: "store_duplicate_product",
  title: "Duplicate a product as an inactive draft",
  description:
    "Staff only (admin/super_admin/store_manager). Copies one product row into a new INACTIVE draft (is_active=false, status=draft, catalog_visible=false) titled '<title> (copy)' with a unique '<slug>-copy' URL. Never publishes. The copy carries no variants, images or orders: set them afterwards with store_set_variants and store_manage_product_media. Use store_get_product_detail to find the source product_id. Every call is audited.",
  inputSchema: {
    product_id: z.string().uuid(),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async ({ product_id, trace_id }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole() as any;

    const { data: source, error: srcErr } = await sb
      .from("products")
      .select("*")
      .eq("id", product_id)
      .maybeSingle();
    if (srcErr) return safeDatabaseError("read the source product", srcErr);
    if (!source) return errorResult("Product not found — verify the product_id", "not_found");

    const { data: slugs, error: slugErr } = await sb.from("products").select("slug");
    if (slugErr) return safeDatabaseError("check product URL slugs", slugErr);
    const taken = new Set(((slugs ?? []) as Array<{ slug: string }>).map((r) => r.slug));
    const slug = slugForDuplicate(source.slug, taken);

    const {
      id: _id,
      created_at: _c,
      updated_at: _u,
      version_id: _v,
      draft_of: _d,
      ...rest
    } = source as Record<string, unknown>;
    const insert = {
      ...rest,
      slug,
      title: `${source.title} (copy)`,
      publish_at: null,
    };

    try {
      // Duplication goes through the product authority so the copy is always a
      // draft (is_active=false / status='draft' / catalog_visible=false) and
      // the write is audited in store_audit_log.
      const { createProductDraft } = await import("@/lib/store/product-authority.server");
      const row = (await createProductDraft(insert, {
        supabase: sb as never,
        userId: guard.userId,
      })) as Record<string, unknown>;
      await sb.from("store_audit_log").insert({
        actor: guard.userId,
        action: "mcp.store_duplicate_product",
        entity: "products",
        entity_id: row?.id ?? null,
        after: {
          via: "mcp",
          source_id: source.id,
          source_slug: source.slug,
          id: row?.id ?? null,
          slug: row?.slug ?? null,
          trace_id: trace_id ?? null,
        },
      });
      return jsonResult(
        withAuditOutcome(row, {
          product_id: row?.id ?? null,
          duplicated_from: source.id,
          draft: row,
        }),
        "product_draft",
      );
    } catch (e) {
      return safeDatabaseError("duplicate the product", e);
    }
  },
});
