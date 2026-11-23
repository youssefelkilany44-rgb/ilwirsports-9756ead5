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
  if (typeof value !== "string") return null;
  const url = value.trim();
  if (
    url.length === 0 ||
    url.length > 2048 ||
    [...url].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)
  )
    return null;
  return /^https?:\/\/[^\s]+$/i.test(url) || /^\/(?!\/)[^\s]*$/.test(url) ? url : null;
}

export function resolveAdminProductMedia(product: AdminMediaProduct) {
  const orderedImages = [...(product.product_images ?? [])].sort(
    (a, b) => (a.position ?? 0) - (b.position ?? 0),
  );
  const imageUrl =
    orderedImages
      .map((item) => safeProductMediaUrl(item.url ?? item.image_url))
      .find((url): url is string => url !== null) ?? null;
  const videoUrl = safeProductMediaUrl(product.video_url);
  const posterUrl = safeProductMediaUrl(product.video_poster_url);
  const thumbUrl = safeProductMediaUrl(product.thumb_url);
  return {
    imageUrl,
    videoUrl,
    thumbnailUrl: (videoUrl ? posterUrl : null) ?? imageUrl ?? thumbUrl ?? posterUrl,
    hasVideo: Boolean(videoUrl),
  };
}
