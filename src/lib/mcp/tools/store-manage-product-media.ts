import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseForUser, supabaseServiceRole } from "./_admin";
import {
  confirmMutation,
  confirmProductImages,
  previewMutation,
  previewProductImages,
  StaffAccessError,
  type ProductImageAction,
} from "@/lib/store/product-authority.server";
import {
  MEDIA_PROTOCOL_ACTIONS,
  mediaPatchFor,
  mediaArtworkInputSchema,
  mediaPrimaryInputSchema,
  mediaSpinFramesSchema,
  mediaVideoInputSchema,
} from "@/lib/store-media-input";
import { resolveProductMedia } from "@/lib/store/product-media-resolver";
import { classifyToolError } from "../_telemetry";
import { PRODUCT_MEDIA_GUIDANCE } from "@/lib/store/merchandising-presentation";

function safeDatabaseError(operation: string, error: unknown) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: `Could not ${operation}.` });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask a store admin to check this operation.";
  return errorResult(`store_manage_product_media: ${mapped.message} — ${hint}`, mapped.code);
}

/**
 * Spec 017 FR-017-31 — full photo control on ANY product (live or draft).
 * list / add (from a URL — re-hosted into ILWIR storage) / remove / set alt /
 * reorder / make primary (position 0). A LIVE product is never left without a
 * photo: removing its last image is refused (catalog truth).
 *
 * 021 T041 / FR-025 — set_video, set_spin and set_primary_media go through the shared preview/confirm protocol.
 * 021 converge T068 / FR-030 — add, remove, set_alt, reorder and make_primary go through the same protocol. The
 * product authority owns the diff hash, the stale refusal and the single durable audit row (one database
 * transaction). This tool never writes a photo row or an audit row itself. A re-host happens only at confirm, after
 * the hash is verified, so a refused confirm stores no file.
 */
export default defineTool({
  name: "store_manage_product_media",
  title: "Store: add, remove, reorder or label product photos",
  description:
    "Staff only. Works on live and draft products. action=list shows the photos (id, url, alt, position) and independent media references, recommended artwork sizes and storefront fitting rules. Photo changes use the preview/confirm protocol: call without confirm for the diff and diff_hash, then call with confirm=true and that diff_hash. add takes image_url (fetched and re-hosted to ILWIR storage only at confirm) and optional alt. remove deletes a photo by image_id (refused if it is the last photo of a live product). set_alt takes image_id and alt. reorder takes image_ids in the new order (every photo exactly once). make_primary moves one photo (image_id) to the front, the storefront hero. set_video / set_spin / set_primary_media take video, spin_frames (up to 72 https URLs) or primary_media (image|video). set_grid_thumbnail and set_video_poster use asset_id from the verified media library, an existing gallery image_id, or artwork_url (public HTTPS artwork or null to clear); preview and confirm independently without changing gallery order or video URL. Only use images the owner has the rights to.",
  inputSchema: {
    product_id: z.string().uuid(),
    action: z.enum(["list", "add", "remove", "set_alt", "reorder", "make_primary", "set_video", "set_spin", "set_primary_media", "set_grid_thumbnail", "set_video_poster"]),
    image_url: z.string().url().max(2048).optional(),
    image_id: z.string().uuid().optional(),
    image_ids: z.array(z.string().uuid()).max(30).optional(),
    alt: z.string().trim().max(200).optional(),
    video: mediaVideoInputSchema.optional(),
    spin_frames: mediaSpinFramesSchema.optional(),
    primary_media: mediaPrimaryInputSchema.optional(),
    artwork_url: mediaArtworkInputSchema.optional(),
    asset_id: z.string().uuid().optional(),
    confirm: z.boolean().default(false),
    diff_hash: z.string().min(16).max(128).optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    const sb = supabaseServiceRole() as any;

    const { data: product, error: productError } = await sb
      .from("products")
      .select("id, title, slug, is_active, thumb_url, video_url, video_poster_url, primary_media")
      .eq("id", input.product_id)
      .maybeSingle();
    if (productError) return safeDatabaseError("read the product", productError);
    if (!product) return errorResult("Product not found.", "not_found");
    const readImages = async () => {
      const { data, error } = await sb
        .from("product_images")
        .select("id, url, alt, position")
        .eq("product_id", input.product_id)
        .order("position", { ascending: true });
      if (error) throw Object.assign(new Error("Could not read product images."), { code: error.code });
      return (data ?? []) as Array<{ id: string; url: string; alt: string | null; position: number }>;
    };
    const done = async (extra: Record<string, unknown> = {}) => {
      let images;
      try {
        images = await readImages();
      } catch (error) {
        return safeDatabaseError("verify the product media state", error);
      }
      return jsonResult(
        { product: { id: product.id, title: product.title, live: product.is_active, url: `https://ilwirsports.app/product/${product.slug}` }, images, media: resolveProductMedia({...product, product_images:images}), media_guidance: PRODUCT_MEDIA_GUIDANCE, ...extra },
        "product_media",
      );
    };

    switch (input.action) {
      case "set_video":
      case "set_spin":
      case "set_primary_media":
      case "set_grid_thumbnail":
      case "set_video_poster":
        if(input.action==="set_grid_thumbnail"||input.action==="set_video_poster"){
          const count=Number(input.asset_id!==undefined)+Number(input.image_id!==undefined)+Number(input.artwork_url!==undefined);
          if(count!==1)return errorResult("Choose exactly one asset_id, existing gallery image_id, or artwork_url (null clears).","invalid_input");
          try{
            if(input.asset_id){
              const a=await (await import("@/lib/store/media-library.server")).readVerifiedMediaAsset(guard.userId,input.asset_id);
              if(!a.mime.startsWith("image/"))return errorResult("Artwork must be an image.","invalid_input");
              input={...input,artwork_url:mediaArtworkInputSchema.parse(a.publicUrl)};
            }else if(input.image_id){
              const photo=(await readImages()).find(i=>i.id===input.image_id);
              if(!photo)return errorResult("Gallery image does not belong to this product.","not_found");
              input={...input,artwork_url:mediaArtworkInputSchema.parse(photo.url)};
            }
          }catch{return errorResult("Could not verify the selected artwork. No reference was changed.","media_processing_failed");}
        }else if(input.asset_id)return errorResult("asset_id is supported for independent grid artwork and video poster only.","invalid_input");
        return mediaProtocol(input as ProtocolMediaInput, guard.userId, ctx, sb);
      case "list":
        return done();
      case "add":
      case "remove":
      case "set_alt":
      case "reorder":
      case "make_primary":
        return photoProtocol(input as PhotoInput, guard.userId, ctx, done);
    }
  },
});

type PhotoInput = {
  product_id: string;
  action: ProductImageAction;
  image_url?: string;
  image_id?: string;
  image_ids?: string[];
  alt?: string;
  confirm: boolean;
  diff_hash?: string;
};

/** Refusals the authority raises by name. The code is the stable name; the message is for the operator. */
const PHOTO_REFUSALS: Record<string, string> = {
  "stale_preview": "The product changed after the preview. Preview again for a new diff_hash.",
  "last_live_image": "This is the only photo of a LIVE product. Add another photo first, then remove this one.",
  "not_found": "That photo is not on this product.",
  "bad_order": "image_ids must list every photo of this product exactly once.",
  "missing_image_url": "image_url is required.",
  "missing_fields": "image_id and alt are required.",
  "media_processing_failed": "Could not import that image.",
};

function photoChangeFor(input: PhotoInput): { ok: true; change: Record<string, unknown> } | { ok: false; message: string; code: string } {
  switch (input.action) {
    case "add":
      if (!input.image_url) return { ok: false, message: "image_url is required.", code: "missing_image_url" };
      return { ok: true, change: { image_url: input.image_url, alt: input.alt ?? null } };
    case "remove":
      if (!input.image_id) return { ok: false, message: "image_id is required.", code: "missing_image_id" };
      return { ok: true, change: { image_id: input.image_id } };
    case "set_alt":
      if (!input.image_id || !input.alt) return { ok: false, message: "image_id and alt are required.", code: "missing_fields" };
      return { ok: true, change: { image_id: input.image_id, alt: input.alt } };
    case "make_primary":
      if (!input.image_id) return { ok: false, message: "image_id is required.", code: "missing_image_id" };
      return { ok: true, change: { image_id: input.image_id } };
    case "reorder":
      if (!input.image_ids) return { ok: false, message: "image_ids must list every photo of this product exactly once.", code: "bad_order" };
      return { ok: true, change: { order: input.image_ids } };
  }
}

/** Re-hosts the image only when confirm runs, after the authority has verified the diff hash. */
async function rehostImage(imageUrl: string): Promise<{ url: string }> {
  try {
    const { brandImageAssetForStore } = await import("@/lib/brand-image-asset.server");
    const stored = await brandImageAssetForStore(imageUrl);
    return { url: stored.plainUrl };
  } catch {
    throw new Error("media_processing_failed");
  }
}

async function photoProtocol(
  input: PhotoInput,
  userId: string,
  ctx: Parameters<typeof supabaseForUser>[0],
  done: (extra?: Record<string, unknown>) => Promise<ReturnType<typeof jsonResult> | ReturnType<typeof errorResult>>,
) {
  const planned = photoChangeFor(input);
  if (!planned.ok) return errorResult(planned.message, planned.code);
  const authority = { supabase: supabaseForUser(ctx), userId };
  try {
    if (!input.confirm) {
      const preview = await previewProductImages(
        { productId: input.product_id, action: input.action, change: planned.change },
        authority,
      );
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
    const applied = await confirmProductImages(
      {
        productId: input.product_id,
        action: input.action,
        change: planned.change,
        diffHash: input.diff_hash,
        ...(input.action === "add" && input.image_url
          ? { materialize: () => rehostImage(input.image_url as string) }
          : {}),
      },
      authority,
    );
    return done({ action: input.action, changed: applied.changed, audit_id: applied.audit_id });
  } catch (error) {
    if (error instanceof StaffAccessError) return errorResult("Staff access required for this product.", "forbidden");
    const message = error instanceof Error ? error.message : "";
    if (message in PHOTO_REFUSALS) return errorResult(PHOTO_REFUSALS[message], message);
    return safeDatabaseError("update product media", error);
  }
}

type ProtocolMediaInput = {
  product_id: string;
  action: (typeof MEDIA_PROTOCOL_ACTIONS)[number];
  video?: z.infer<typeof mediaVideoInputSchema>;
  spin_frames?: string[];
  primary_media?: "image" | "video";
  artwork_url?: string | null;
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
    const { data: product, error } = await sb.from("products").select("video_url").eq("id", input.product_id).maybeSingle();
    if (error) return safeDatabaseError("read the product video", error);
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
    return safeDatabaseError("update product media", error);
  }
}
