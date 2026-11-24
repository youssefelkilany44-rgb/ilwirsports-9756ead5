import { publicMediaUrl, resolveProductMedia } from "./product-media-resolver";

/** Safe media projection for the merchant product index (Spec 037 A29).
 * Rendering a video poster does not imply the video is a publishable image.
 */
export type AdminMediaProduct = {
  product_images?: Array<{
    url?: string | null;
    image_url?: string | null;
    position?: number | null;
  }> | null;
  video_url?: string | null;
  video_poster_url?: string | null;
  thumb_url?: string | null;
  primary_media?: string | null;
};

export function safeProductMediaUrl(value: unknown): string | null {
  return publicMediaUrl(value);
}

export function resolveAdminProductMedia(product: AdminMediaProduct) {
  const media = resolveProductMedia({ ...product, product_images: (product.product_images ?? []).map(i => ({ ...i, url: i.url ?? i.image_url })) });
  return {
    imageUrl: media.primary,
    videoUrl: media.video,
    posterUrl: media.poster,
    thumbnailUrl: media.explicitGrid ?? (media.video ? media.poster : null) ?? media.grid,
    hasVideo: Boolean(media.video),
  };
}
