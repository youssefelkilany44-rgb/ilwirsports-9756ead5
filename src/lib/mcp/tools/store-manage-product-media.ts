import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseForUser, supabaseServiceRole } from "./_admin";
import { confirmMutation, previewMutation, StaffAccessError } from "@/lib/store/product-authority.server";
import {
  MEDIA_PROTOCOL_ACTIONS,
  mediaPatchFor,
  mediaPrimaryInputSchema,
  mediaSpinFramesSchema,
  mediaVideoInputSchema,
} from "@/lib/store-media-input";

/**
 * Spec 017 FR-017-31 — full photo control on ANY product (live or draft).
 * list / add (from a URL — re-hosted into ILWIR storage) / remove / set alt /
 * reorder / make primary (position 0). A LIVE product is never left without a
 * photo: removing its last image is refused (catalog truth).
 *
 * 021 T041 / FR-025 — set_video, set_spin and set_primary_media are validated and written on the shared
 * preview/confirm protocol (product columns through the database-owned confirm). Their preview fetches
 * nothing. The photo-row actions above still write their own rows and are NOT on that protocol yet.
 */
export default defineTool({
  name: "store_manage_product_media",
  title: "Store: add, remove, reorder or label product photos",
  description:
    "Staff only. Works on live and draft products. action=list shows the photos (id, url, alt, position). action=add takes image_url (it is fetched safely and re-hosted to ILWIR storage) and optional alt. action=remove deletes a photo by image_id (refused if it is the last photo of a live product). action=set_alt sets alt text. action=reorder takes image_ids in the new order. action=make_primary moves one photo to the front (the storefront hero). action=set_video / set_spin / set_primary_media take video, spin_frames (up to 72 https URLs) or primary_media (image|video) and use the preview/confirm protocol: call without confirm for the diff_hash, then call with confirm=true and that diff_hash. Only use images the owner has the rights to.",
  inputSchema: {
    product_id: z.string().uuid(),
    action: z.enum(["list", "add", "remove", "set_alt", "reorder", "make_primary", "set_video", "set_spin", "set_primary_media"]),
    image_url: z.string().url().max(2048).optional(),
    image_id: z.string().uuid().optional(),
    image_ids: z.array(z.string().uuid()).max(30).optional(),
    alt: z.string().trim().max(200).optional(),
    video: mediaVideoInputSchema.optional(),
    spin_frames: mediaSpinFramesSchema.optional(),
    primary_media: mediaPrimaryInputSchema.optional(),
    confirm: z.boolean().default(false),
    diff_hash: z.string().min(16).max(128).optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole() as any;

    const { data: product } = await sb
      .from("products")
      .select("id, title, slug, is_active")
      .eq("id", input.product_id)
      .maybeSingle();
    if (!product) return errorResult("Product not found.", "not_found");
    const readImages = async () => {
      const { data } = await sb
        .from("product_images")
        .select("id, url, alt, position")
        .eq("product_id", input.product_id)
        .order("position", { ascending: true });
      return (data ?? []) as Array<{ id: string; url: string; alt: string | null; position: number }>;
    };
    const audit = (action: string, after: unknown) =>
      sb.from("store_audit_log").insert({
        actor: guard.userId,
        action: `mcp.store_manage_product_media.${action}`,
        entity: "products",
        entity_id: input.product_id,
        after: { via: "mcp", ...((after as object) ?? {}) },
      });
    const done = async (extra: Record<string, unknown> = {}) =>
      jsonResult(
        { product: { id: product.id, title: product.title, live: product.is_active, url: `https://ilwirsports.app/product/${product.slug}` }, images: await readImages(), ...extra },
        "product_media",
      );

    switch (input.action) {
      case "set_video":
      case "set_spin":
      case "set_primary_media":
        return mediaProtocol(input as ProtocolMediaInput, guard.userId, ctx, sb);
      case "list":
        return done();
      case "add": {
        if (!input.image_url) return errorResult("image_url is required.", "missing_image_url");
        let url = input.image_url;
        try {
          const { brandImageAssetForStore } = await import("@/lib/brand-image-asset.server");
          const stored = await brandImageAssetForStore(input.image_url);
          url = stored.plainUrl;
        } catch (e) {
          return errorResult(`Could not import that image: ${e instanceof Error ? e.message : "error"}`, "media_processing_failed");
        }
        const imgs = await readImages();
        const position = imgs.length ? Math.max(...imgs.map((i) => i.position)) + 1 : 0;
        const alt = input.alt || `${product.title} — photo ${imgs.length + 1}`.slice(0, 200);
        const { error } = await sb.from("product_images").insert({ product_id: input.product_id, url, alt, position });
        if (error) return errorResult(error.message, "write_failed");
        await audit("add", { url, position });
        return done({ added: { url, alt, position } });
      }
      case "remove": {
        if (!input.image_id) return errorResult("image_id is required.", "missing_image_id");
        const imgs = await readImages();
        if (!imgs.some((i) => i.id === input.image_id)) return errorResult("That photo is not on this product.", "not_found");
        if (product.is_active && imgs.length <= 1) {
          return errorResult("This is the only photo of a LIVE product. Add another photo first, then remove this one.", "last_live_image");
        }
        const { error } = await sb.from("product_images").delete().eq("id", input.image_id).eq("product_id", input.product_id);
        if (error) return errorResult(error.message, "write_failed");
        await audit("remove", { image_id: input.image_id });
        return done({ removed: input.image_id });
      }
      case "set_alt": {
        if (!input.image_id || !input.alt) return errorResult("image_id and alt are required.", "missing_fields");
        const { error } = await sb.from("product_images").update({ alt: input.alt }).eq("id", input.image_id).eq("product_id", input.product_id);
        if (error) return errorResult(error.message, "write_failed");
        await audit("set_alt", { image_id: input.image_id });
        return done();
      }
      case "reorder":
      case "make_primary": {
        const imgs = await readImages();
        let order: string[];
        if (input.action === "make_primary") {
          if (!input.image_id || !imgs.some((i) => i.id === input.image_id)) return errorResult("image_id must be one of this product's photos.", "not_found");
          order = [input.image_id, ...imgs.map((i) => i.id).filter((id) => id !== input.image_id)];
        } else {
          order = input.image_ids ?? [];
          const have = new Set(imgs.map((i) => i.id));
          if (order.length !== imgs.length || !order.every((id) => have.has(id))) {
            return errorResult("image_ids must list every photo of this product exactly once.", "bad_order");
          }
        }
        for (let i = 0; i < order.length; i++) {
          const { error } = await sb.from("product_images").update({ position: i }).eq("id", order[i]).eq("product_id", input.product_id);
          if (error) return errorResult(error.message, "write_failed");
        }
        await audit(input.action, { order });
        return done();
      }
    }
  },
});

type ProtocolMediaInput = {
  product_id: string;
  action: (typeof MEDIA_PROTOCOL_ACTIONS)[number];
  video?: z.infer<typeof mediaVideoInputSchema>;
  spin_frames?: string[];
  primary_media?: "image" | "video";
  confirm: boolean;
  diff_hash?: string;
};

/**
 * 021 T041 — validate, then preview (writes nothing) or confirm (one database-owned audit row). Nothing here
 * fetches a URL: the inputs are https-only and stored as given, so a preview cannot reach the network.
 */
async function mediaProtocol(
  input: ProtocolMediaInput,
  userId: string,
  ctx: Parameters<typeof supabaseForUser>[0],
  sb: any,
) {
  const patch = mediaPatchFor(input.action, input);
  if (!patch) return errorResult(`${input.action} needs its matching field.`, "missing_fields");

  if (input.action === "set_primary_media" && input.primary_media === "video") {
    // A video primary needs a video. This request does not set one, so the product must already have one.
    const { data: product } = await sb.from("products").select("video_url").eq("id", input.product_id).maybeSingle();
    if (!product) return errorResult("Product not found.", "not_found");
    if (!product.video_url) {
      return errorResult("primary_media 'video' needs a video. Set one with action=set_video first.", "video_required");
    }
  }

  const authority = { supabase: supabaseForUser(ctx), userId };
  const request = { productId: input.product_id, tool: "store_manage_product_media" as const, patch };
  try {
    if (!input.confirm) {
      const preview = await previewMutation(request, authority);
      return jsonResult(
        {
          mode: "preview",
          product_id: input.product_id,
          action: input.action,
          diff: preview.diff,
          diff_hash: preview.diffHash,
          confirmation_required: true,
        },
        "product_media",
      );
    }
    if (!input.diff_hash) {
      return errorResult("confirm=true needs the diff_hash from the preview. Call without confirm first.", "diff_hash_required");
    }
    const applied = await confirmMutation({ ...request, diffHash: input.diff_hash }, authority);
    return jsonResult(
      { product_id: input.product_id, action: input.action, changed: applied.changed, audit_id: applied.audit_id },
      "product_media",
    );
  } catch (error) {
    if (error instanceof StaffAccessError) return errorResult("Staff access required for this product.", "forbidden");
    const message = error instanceof Error ? error.message : "";
    if (message.includes("stale_preview")) {
      return errorResult("The product changed after the preview. Preview again for a new diff_hash.", "stale_preview");
    }
    if (message.includes("protected_field")) return errorResult("A protected field cannot be changed here.", "unknown_field");
    return errorResult("Media update failed", "media_update_failed");
  }
}
