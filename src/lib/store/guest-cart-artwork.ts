import { z } from "zod";
import { isPublicCatalogueEligible } from "@/lib/store-public-catalogue-eligibility";
import { resolveProductMedia } from "./product-media-resolver";
import type { ProjectedMediaSlot } from "./product-media-slots";

const uuid = z
  .string()
  .uuid()
  .transform((value) => value.toLowerCase());
export const GuestCartArtworkRequestSchema = z
  .object({
    variantIds: z.array(uuid).max(20),
  })
  .strict();

export type GuestCartArtwork = {
  variantId: string;
  productId: string;
  slug: string;
  title: string;
  variantLabel: string | null;
  image: string | null;
  fallbackImage: string | null;
};

type Row = Record<string, unknown>;
function record(value: unknown): value is Row {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function id(value: unknown): string | null {
  const parsed = uuid.safeParse(value);
  return parsed.success ? parsed.data : null;
}
function label(value: unknown, max = 240): string | null {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
}

/** Request identity only. Quantity, prices, customisation and tokens stay with checkout. */
export function guestCartArtworkIds(lines: readonly { variant_id?: unknown }[]): string[] {
  return [
    ...new Set(
      lines.slice(0, 20).flatMap((line) => {
        const variant = id(line.variant_id);
        return variant ? [variant] : [];
      }),
    ),
  ].sort();
}

/** Joins only verified public variant -> product rows, then uses the shared media resolver. */
export function projectGuestCartArtwork(
  requested: readonly string[],
  variants: readonly unknown[],
  products: readonly unknown[],
  images: readonly unknown[],
  slots: ReadonlyMap<string, ProjectedMediaSlot[]>,
): GuestCartArtwork[] {
  const wanted = new Set(GuestCartArtworkRequestSchema.parse({ variantIds: requested }).variantIds);
  const productById = new Map<string, Row>();
  for (const value of products) {
    if (!record(value)) continue;
    const productId = id(value.id);
    const slug = label(value.slug, 120);
    if (productId && slug && isPublicCatalogueEligible({ slug })) productById.set(productId, value);
  }
  const imageByProduct = new Map<string, Row[]>();
  for (const value of images) {
    if (!record(value)) continue;
    const productId = id(value.product_id);
    if (!productId || !productById.has(productId)) continue;
    const list = imageByProduct.get(productId) ?? [];
    list.push(value);
    imageByProduct.set(productId, list);
  }
  const result = new Map<string, GuestCartArtwork>();
  for (const value of variants) {
    if (!record(value)) continue;
    const variantId = id(value.id),
      productId = id(value.product_id);
    if (!variantId || !productId || !wanted.has(variantId) || result.has(variantId)) continue;
    const product = productById.get(productId);
    if (!product) continue;
    const media = resolveProductMedia(
      {
        ...product,
        product_images: imageByProduct.get(productId) ?? [],
        media_slots: slots.get(productId) ?? [],
      },
      variantId,
    );
    const candidates = [
      ...new Set(
        [
          media.cart,
          media.variant,
          media.primary,
          product.product_kind === "digital_download" ? media.digitalCover : null,
          media.poster,
        ].filter((url): url is string => !!url),
      ),
    ];
    result.set(variantId, {
      variantId,
      productId,
      slug: label(product.slug, 120)!,
      title: label(product.title) ?? "ILWIR item",
      variantLabel:
        [label(value.size, 80), label(value.color, 80)].filter(Boolean).join(" · ") || null,
      image: candidates[0] ?? null,
      fallbackImage: candidates[1] ?? null,
    });
  }
  return [...wanted].flatMap((variantId) =>
    result.has(variantId) ? [result.get(variantId)!] : [],
  );
}
