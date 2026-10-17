import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { archivePatch } from "@/lib/product-lifecycle";

/**
 * Spec 016 FR-016-20 — take a product off the storefront. Unpublish goes
 * through the product authority's unpublishProduct (atomic RPC, all three
 * visibility flags); archive applies the same archivePatch admin.functions
 * archiveProduct uses. Publishing is NOT offered here — it stays with
 * store_publish_product_with_confirmation.
 */
export default defineTool({
  name: "store_set_product_active",
  title: "Unpublish or archive a product",
  description:
    "Staff only (admin/super_admin/store_manager). Takes a product off the storefront: mode='unpublish' returns it to an inactive draft; mode='archive' archives it (hidden, kept for order history). Requires confirm=true — call without it first to see the preview. To PUBLISH use store_publish_product_with_confirmation instead; this tool never publishes.",
  inputSchema: {
    product_id: z.string().uuid(),
    mode: z.enum(["unpublish", "archive", "restore"]).default("unpublish"),
    confirm: z.boolean().default(false),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ product_id, mode, confirm, trace_id }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole() as any;
    const { data: before, error: readErr } = await sb
      .from("products")
      .select("id, title, slug, is_active, status, catalog_visible")
      .eq("id", product_id)
      .maybeSingle();
    if (readErr) return errorResult("Could not read the product", "read_failed");
    if (!before) return errorResult("Product not found", "not_found");

    // 021 G1: restore only ever acts on an archived product. Anything else is refused, never
    // silently re-drafted, so an active or unpublished product is not disturbed.
    if (mode === "restore" && before.status !== "archived") {
      return errorResult(
        "Only an archived product can be restored. Use mode 'unpublish' to take a live product off the storefront.",
        "not_archived",
      );
    }

    const preview = {
      product_id,
      title: before.title,
      current: { is_active: before.is_active, status: before.status, catalog_visible: before.catalog_visible },
      after:
        mode === "archive"
          ? { is_active: false, status: "archived", catalog_visible: false }
          : { is_active: false, status: "draft", catalog_visible: false },
    };
    if (!confirm) {
      return jsonResult(
        {
          preview,
          confirmation_required: true,
          next_action: "Confirm with the owner that this product should leave the storefront, then call again with confirm=true.",
        },
        "product_visibility",
      );
    }
    if (mode === "unpublish" && before.is_active !== true && before.status !== "published") {
      return jsonResult({ product_id, unchanged: true, current: preview.current }, "product_visibility");
    }
    if (mode === "archive" && before.status === "archived") {
      return jsonResult({ product_id, unchanged: true, current: preview.current }, "product_visibility");
    }

    let row: Record<string, any> | null = null;
    let slugSuffixed: string | null = null;
    try {
      if (mode === "restore") {
        // Restore goes through the shared authority: the same staff check and audit as unpublish.
        const { restoreProductVisibility } = await import("@/lib/store/product-authority.server");
        const restored = await restoreProductVisibility({ productId: product_id }, {
          supabase: sb as never,
          userId: guard.userId,
        });
        row = restored.row;
        slugSuffixed = restored.slugSuffixed;
      } else if (mode === "unpublish") {
        const { unpublishProduct } = await import("@/lib/store/product-authority.server");
        row = (await unpublishProduct({ productId: product_id }, {
          supabase: sb as never,
          userId: guard.userId,
        })) as Record<string, any>;
      } else {
        const { data, error } = await sb
          .from("products")
          .update(archivePatch(new Date().toISOString()))
          .eq("id", product_id)
          .select("id, is_active, status, catalog_visible")
          .single();
        if (error) throw new Error(error.message);
        row = data;
      }
    } catch (e) {
      return errorResult(e instanceof Error ? e.message : "Visibility change failed", "update_failed");
    }

    await sb.from("store_audit_log").insert({
      actor: guard.userId,
      action: "mcp.store_set_product_active",
      entity: "products",
      entity_id: product_id,
      before: preview.current,
      after: { via: "mcp", mode, result: row ? { is_active: row.is_active, status: row.status } : null, trace_id: trace_id ?? null },
    });
    // Spec 019 T106: the article is kept in step by the publish authority's own
    // effects (unpublishProduct → onProductUnpublished), so the old ILIKE-based
    // syncProductArticleVisibility call here is gone — one owner, not two.
    return jsonResult(
      {
        product_id,
        mode,
        is_active: row?.is_active ?? false,
        status: row?.status ?? (mode === "archive" ? "archived" : "draft"),
        catalog_visible: row?.catalog_visible ?? false,
        // Set only when a restore had to suffix a colliding slug. Reported, never silent.
        ...(slugSuffixed ? { slug_suffixed: slugSuffixed } : {}),
      },
      "product_visibility",
    );
  },
});
