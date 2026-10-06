import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";

/**
 * Spec 017 FR-017-31 — full photo control on ANY product (live or draft).
 * list / add (from a URL — re-hosted into ILWIR storage) / remove / set alt /
 * reorder / make primary (position 0). A LIVE product is never left without a
 * photo: removing its last image is refused (catalog truth).
 */
export default defineTool({
  name: "store_manage_product_media",
  title: "Store: add, remove, reorder or label product photos",
  description:
    "Staff only. Works on live and draft products. action=list shows the photos (id, url, alt, position). action=add takes image_url (it is fetched safely and re-hosted to ILWIR storage) and optional alt. action=remove deletes a photo by image_id (refused if it is the last photo of a live product). action=set_alt sets alt text. action=reorder takes image_ids in the new order. action=make_primary moves one photo to the front (the storefront hero). Only use images the owner has the rights to.",
  inputSchema: {
    product_id: z.string().uuid(),
    action: z.enum(["list", "add", "remove", "set_alt", "reorder", "make_primary"]),
    image_url: z.string().url().max(2048).optional(),
    image_id: z.string().uuid().optional(),
    image_ids: z.array(z.string().uuid()).max(30).optional(),
    alt: z.string().trim().max(200).optional(),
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
