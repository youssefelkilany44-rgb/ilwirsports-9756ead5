import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { safeStoreToolError } from "./_safe-store-error";

export default defineTool({
  name: "attach_product_media_with_confirmation",
  title: "Attach approved media to a product draft",
  description:
    "Admin or store manager. Preview, then confirm attachment of an owned/licensed public image to an inactive product draft. Rehosts the asset in ILWIR storage, optionally applies the catalog frame, and never publishes the product. Media must meet docs/store/product-media-standard.md (1600x2000 4:5 main, 1200px min edge, alt required, <=1.5MB webp/avif); publish readiness refuses missing_alt and bad_image_format.",
  inputSchema: {
    product_id: z.string().uuid(),
    image_url: z.string().url(),
    rights: z.enum(["owned", "licensed", "unknown"]).default("unknown"),
    use_ilwir_frame: z.boolean().default(true),
    alt: z.string().max(180).optional(),
    confirm: z.boolean().default(false),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  },
  handler: async (
    { product_id, image_url, rights, use_ilwir_frame, alt, confirm, trace_id },
    ctx,
  ) => {
    // 025 S014: attaching media to an existing product is day-to-day store work and
    // does not change money or publication state, so the store manager may do it.
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole();
    const { data: product, error } = await sb
      .from("products")
      .select("id, title, is_active, status, draft_of")
      .eq("id", product_id)
      .maybeSingle();
    if (error)
      return safeStoreToolError("attach_product_media_with_confirmation", "read the product draft", error, "read_failed");
    if (!product) return errorResult("Product not found", "not_found");
    if (product.is_active === true || product.status === "active") {
      return errorResult(
        "This product is live. Create or select an inactive draft before attaching generated media.",
        "live_product_blocked",
      );
    }
    if (rights === "unknown") {
      return errorResult(
        "Image rights must be confirmed as owned or licensed before ILWIR stores the asset.",
        "rights_confirmation_required",
      );
    }

    const preview = {
      product_id,
      product_title: product.title,
      image_url,
      rights,
      transform: use_ilwir_frame ? "non-destructive ILWIR catalog frame" : "plain rehost",
      destination: "inactive product draft only",
      will_publish: false,
      trace_id: trace_id ?? null,
    };
    if (!confirm) {
      return jsonResult(
        {
          preview,
          confirmation_required: true,
          next_action:
            "Compare the image with the source product, verify every visible feature and logo, then call again with confirm=true.",
        },
        "media_attachment_preview",
      );
    }

    try {
      const { brandImageAssetForStore } = await import("@/lib/brand-image-asset.server");
      const stored = await brandImageAssetForStore(image_url);
      const selectedUrl =
        use_ilwir_frame && stored.brandedUrl ? stored.brandedUrl : stored.plainUrl;
      const { data: duplicate, error: duplicateReadError } = await sb
        .from("product_images")
        .select("id, url, alt, position")
        .eq("product_id", product_id)
        .eq("url", selectedUrl)
        .maybeSingle();
      if (duplicateReadError) {
        return safeStoreToolError("attach_product_media_with_confirmation", "read existing product media", duplicateReadError, "read_failed");
      }
      if (duplicate) {
        return jsonResult(
          {
            attached: duplicate,
            product_id,
            remained_draft: true,
            published: false,
            already_attached: true,
          },
          "media_attachment",
        );
      }
      const { data: last, error: lastReadError } = await sb
        .from("product_images")
        .select("position")
        .eq("product_id", product_id)
        .order("position", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (lastReadError) {
        return safeStoreToolError("attach_product_media_with_confirmation", "read existing product media positions", lastReadError, "read_failed");
      }
      const position = Number.isFinite(Number(last?.position)) ? Number(last?.position) + 1 : 0;
      const { data: attached, error: insertError } = await sb
        .from("product_images")
        .insert({
          product_id,
          url: selectedUrl,
          alt: alt?.trim() || `${product.title} - ILWIR SPORTS`,
          position,
        })
        .select("id, url, alt, position")
        .single();
      if (insertError)
        return safeStoreToolError("attach_product_media_with_confirmation", "attach the stored image", insertError, "attach_failed");

      const { error: auditError } = await sb.from("store_audit_log").insert({
        actor: guard.userId,
        action: "draft.product_media_attached",
        entity: "product",
        entity_id: product_id,
        after: {
          via: "mcp",
          image_id: attached.id,
          rights,
          use_ilwir_frame,
          trace_id: trace_id ?? null,
        },
      });
      if (auditError) {
        await sb.from("product_images").delete().eq("id", attached.id);
        const storedPaths = [stored.plainPath, stored.brandedPath].filter((path): path is string =>
          Boolean(path),
        );
        if (storedPaths.length) await sb.storage.from("store-assets").remove(storedPaths);
        return safeStoreToolError("attach_product_media_with_confirmation", "record the media audit row; the attachment was rolled back", auditError, "audit_failed");
      }

      return jsonResult(
        {
          attached,
          product_id,
          remained_draft: true,
          published: false,
          source_rehosted: true,
          ilwir_frame_applied: selectedUrl === stored.brandedUrl,
        },
        "media_attachment",
      );
    } catch (error) {
      if ((error as { code?: unknown } | null)?.code) {
        return safeStoreToolError("attach_product_media_with_confirmation", "fetch, transform, or store the image", error);
      }
      return errorResult(
        "attach_product_media_with_confirmation: The image could not be safely fetched, transformed, or stored. — Use a public direct image URL and retry.",
        "media_processing_failed",
      );
    }
  },
});
