import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { uniqueSlugFrom } from "@/lib/slug";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";

const rightsSchema = z.enum(["owned", "licensed", "unknown"]);

export default defineTool({
  name: "import_product_url_as_draft",
  title: "Import a supplier URL as a product draft",
  description:
    "Admin-only. Extract real public product facts, preview them, then create an inactive ILWIR SPORTS draft only after confirm=true. Price, variants, stock, identifiers, claims, and image rights are never invented.",
  inputSchema: {
    source_url: z.string().url(),
    image_rights: rightsSchema.default("unknown"),
    attach_source_images: z.boolean().default(false),
    apply_ilwir_frame: z.boolean().default(true),
    confirm: z.boolean().default(false),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  },
  handler: async (
    { source_url, image_rights, attach_source_images, apply_ilwir_frame, confirm, trace_id },
    ctx,
  ) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);

    const sb = supabaseServiceRole();
    let existing: {
      id: string;
      slug: string;
      title: string;
      status: string;
      is_active: boolean;
    } | null = null;
    if (confirm) {
      const existingRead = await sb
        .from("products")
        .select("id, slug, title, status, is_active")
        .eq("is_active", false)
        .contains("metadata", { imported_from: source_url })
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (existingRead.error) return errorResult(existingRead.error.message, "read_failed");
      existing = existingRead.data;
    }

    let extracted: Awaited<
      ReturnType<(typeof import("@/lib/product-import.functions"))["extractProductImportPreview"]>
    >;
    try {
      const { extractProductImportPreview } = await import("@/lib/product-import.functions");
      extracted = await extractProductImportPreview(source_url);
    } catch {
      return errorResult(
        "The supplier page could not be safely read. Use a public product URL, an Apify dataset, or upload verified facts and media manually.",
        "source_unavailable",
      );
    }

    const factsFound = Boolean(extracted.title || extracted.description || extracted.images.length);
    const canAttachImages =
      attach_source_images && image_rights !== "unknown" && extracted.images.length > 0;
    const preview = {
      source_url,
      provider: extracted.provider,
      extracted: {
        title: extracted.title,
        description: extracted.description,
        price_cents: extracted.price_cents,
        currency: extracted.currency,
        brand: extracted.brand,
        product_type: extracted.product_type,
        gtin: extracted.gtin,
        mpn: extracted.mpn,
        images: extracted.images.slice(0, 6),
      },
      attempts: extracted.attempts,
      degraded: extracted.degraded,
      message: extracted.message,
      recovery: extracted.recovery,
      draft_write: {
        will_create_inactive_draft: factsFound,
        will_publish: false,
        attach_source_images: canAttachImages,
        image_rights,
        image_warning:
          attach_source_images && image_rights === "unknown"
            ? "Source images will not be stored until rights are confirmed as owned or licensed."
            : null,
      },
      missing_truth: [
        !extracted.title ? "title" : null,
        !extracted.description ? "description" : null,
        !extracted.price_cents ? "verified positive price" : null,
        extracted.images.length === 0 ? "product media" : null,
      ].filter(Boolean),
      trace_id: trace_id ?? null,
    };

    if (!confirm) {
      return jsonResult(
        {
          preview,
          confirmation_required: factsFound,
          next_action: factsFound
            ? "Review the extracted facts and image rights, then call again with confirm=true to create an inactive draft."
            : "No reliable product facts were found. Follow one recovery path; do not confirm a blank draft.",
        },
        "product_import_preview",
      );
    }
    if (!factsFound || !extracted.title?.trim()) {
      return errorResult(
        "A draft needs a real product title. The source returned no reliable title, so nothing was created.",
        "insufficient_product_truth",
      );
    }
    if (attach_source_images && image_rights === "unknown") {
      return errorResult(
        "Confirm image rights as owned or licensed, or retry with attach_source_images=false.",
        "image_rights_required",
      );
    }

    if (existing) {
      return jsonResult(
        {
          product: existing,
          already_imported: true,
          remained_draft: true,
          published: false,
          next_action:
            "Open the existing draft, complete truth fields and media, then run the publish validator.",
        },
        "product_import",
      );
    }

    let slug: string;
    try {
      slug = await uniqueSlugFrom(extracted.title, async (candidate) => {
        const { count, error: slugCountError } = await sb
          .from("products")
          .select("id", { count: "exact", head: true })
          .eq("slug", candidate);
        if (slugCountError) throw slugCountError;
        return (count ?? 0) > 0;
      });
    } catch {
      return errorResult("Could not check product slug availability.", "read_failed");
    }
    const metadata = {
      imported_from: source_url,
      import_provider: extracted.provider,
      import_attempts: extracted.attempts,
      import_degraded: extracted.degraded,
      source_brand: extracted.brand,
      product_type: extracted.product_type,
      gtin: extracted.gtin,
      mpn: extracted.mpn,
      source_image_candidates: extracted.images.slice(0, 6),
      source_image_rights: image_rights,
      benefits: [],
      limited: false,
      trace_id: trace_id ?? null,
    };
    const { data: product, error: productError } = await sb
      .from("products")
      .insert({
        slug,
        title: extracted.title.trim(),
        description: extracted.description?.trim() || "",
        price_cents: extracted.price_cents ?? 0,
        currency: extracted.currency?.trim().toUpperCase() || "MYR",
        is_active: false,
        status: "draft",
        metadata,
      })
      .select("id, slug, title, status, is_active")
      .single();
    if (productError || !product) {
      return errorResult("The inactive product draft could not be created.", "draft_create_failed");
    }

    const storedPaths: string[] = [];
    let attachedImages = 0;
    if (canAttachImages) {
      try {
        const { brandImageAssetForStore } = await import("@/lib/brand-image-asset.server");
        let position = 0;
        let firstThumbUrl: string | null = null;
        for (const imageUrl of extracted.images.slice(0, 6)) {
          const stored = await brandImageAssetForStore(imageUrl);
          storedPaths.push(stored.plainPath);
          if (stored.brandedPath) storedPaths.push(stored.brandedPath);
          // The 1:1 WebP thumb of the FIRST image becomes the product thumbnail.
          // Tracked in storedPaths so a rollback removes it too.
          if (stored.thumbPath) storedPaths.push(stored.thumbPath);
          if (position === 0 && stored.thumbUrl) firstThumbUrl = stored.thumbUrl;
          const selectedUrl =
            apply_ilwir_frame && stored.brandedUrl ? stored.brandedUrl : stored.plainUrl;
          const { error: imageError } = await sb.from("product_images").insert({
            product_id: product.id,
            url: selectedUrl,
            alt: `${product.title} - ILWIR SPORTS`,
            position,
          });
          if (imageError) throw imageError;
          position += 1;
          attachedImages += 1;
        }
        if (firstThumbUrl) {
          // Best-effort: a product with no thumb_url falls back to primary_media,
          // so a failure here must not roll back a successful import.
          await sb
            .from("products")
            .update({ thumb_url: firstThumbUrl } as never)
            .eq("id", product.id);
        }
      } catch {
        await sb.from("products").delete().eq("id", product.id);
        if (storedPaths.length) await sb.storage.from("store-assets").remove(storedPaths);
        return errorResult(
          "The media pipeline failed, so the new draft and stored assets were rolled back.",
          "media_import_failed",
        );
      }
    }

    const { error: auditError } = await sb.from("store_audit_log").insert({
      actor: guard.userId,
      action: "draft.product_imported_from_url",
      entity: "product",
      entity_id: product.id,
      after: {
        via: "mcp",
        source_url,
        provider: extracted.provider,
        degraded: extracted.degraded,
        attached_images: attachedImages,
        image_rights,
        trace_id: trace_id ?? null,
      },
    });
    if (auditError) {
      await sb.from("products").delete().eq("id", product.id);
      if (storedPaths.length) await sb.storage.from("store-assets").remove(storedPaths);
      return errorResult(
        "The audit record failed, so the draft and stored assets were rolled back.",
        "audit_failed",
      );
    }

    return jsonResult(
      {
        product,
        imported_from: source_url,
        attached_images: attachedImages,
        remained_draft: true,
        published: false,
        missing_truth: preview.missing_truth,
        next_action:
          "Open the draft, verify price/variants/stock/shipping/returns and media, generate grounded copy, preview on phone, then use store_publish_product_with_confirmation.",
      },
      "product_import",
    );
  },
});
