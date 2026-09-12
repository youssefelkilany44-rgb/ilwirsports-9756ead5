import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { validateProductCatalogTruth } from "@/lib/store-product-truth";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";

export default defineTool({
  name: "publish_product_with_confirmation",
  title: "Publish a validated product",
  description:
    "Staff/Admin. Validates product truth and returns a publish preview. Activates the product only after a second call with confirm=true. Never invents missing price, media, identifiers, variants, or claims.",
  inputSchema: {
    product_id: z.string().uuid(),
    confirm: z.boolean().default(false),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async ({ product_id, confirm, trace_id }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);

    const sb = supabaseServiceRole();
    const { data: product, error } = await sb
      .from("products")
      .select(
        "id, title, slug, description, price_cents, currency, is_active, status, archived_at, draft_of, video_poster_url, metadata, product_images(id, url), product_variants(id, size, color, stock, price_cents)",
      )
      .eq("id", product_id)
      .maybeSingle();
    if (error) return errorResult("Could not read the product", "read_failed");
    if (!product) return errorResult("Product not found", "not_found");
    if (product.archived_at || product.draft_of) {
      return errorResult("Archived or child-draft products cannot be published", "invalid_state");
    }

    const truth = validateProductCatalogTruth(product);
    const preview = {
      product_id,
      title: product.title,
      slug: product.slug,
      price: `${(Number(product.price_cents ?? 0) / 100).toFixed(2)} ${product.currency || "MYR"}`,
      stored_images: product.product_images?.length ?? 0,
      variants: product.product_variants?.length ?? 0,
      validation: truth,
      trace_id: trace_id ?? null,
    };
    if (!truth.ok) {
      return jsonResult(
        {
          preview,
          publishable: false,
          published: false,
          next_action: "Fix every validation error, then request this preview again.",
        },
        "product_publish_preview",
      );
    }
    if (product.is_active === true && product.status === "published") {
      return jsonResult(
        { preview, publishable: true, published: true, already_published: true },
        "product_publish_result",
      );
    }
    if (!confirm) {
      return jsonResult(
        {
          preview,
          publishable: true,
          published: false,
          confirmation_required: true,
          next_action:
            "Show this preview to the admin. Publish only after they explicitly approve confirm=true.",
        },
        "product_publish_preview",
      );
    }

    const before = { is_active: product.is_active, status: product.status };
    const { data: updated, error: updateError } = await sb
      .from("products")
      .update({ is_active: true, status: "published" })
      .eq("id", product_id)
      .select("id, title, slug, is_active, status, updated_at")
      .single();
    if (updateError) return errorResult("Could not publish the product", "publish_failed");

    const { error: auditError } = await sb.from("store_audit_log").insert({
      actor: guard.userId,
      action: "store.product_publish",
      entity: "product",
      entity_id: product_id,
      before,
      after: { ...updated, via: "mcp", trace_id: trace_id ?? null },
    });
    if (auditError) {
      const { data: rolledBack, error: rollbackError } = await sb
        .from("products")
        .update({ is_active: before.is_active, status: before.status })
        .eq("id", product_id)
        .select("id, is_active, status")
        .maybeSingle();
      if (
        rollbackError ||
        !rolledBack ||
        rolledBack.is_active !== before.is_active ||
        rolledBack.status !== before.status
      ) {
        return errorResult(
          "Audit failed and publication rollback could not be verified; the product state is unknown.",
          "rollback_failed",
        );
      }
      return errorResult("Audit failed, so publication was rolled back", "audit_failed");
    }

    return jsonResult(
      { preview, publishable: true, published: true, product: updated },
      "product_publish_result",
    );
  },
});
