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
  // URL parsers treat backslashes in special-scheme URLs as slashes. Reject
  // them before accepting an app-relative path to avoid external redirects.
  if (url.includes("\\") || /\s/.test(url)) return null;
  if (url.startsWith("/")) return url.startsWith("//") ? null : url;
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol) || !parsed.hostname) return null;
    // Product media never requires embedding HTTP Basic credentials in a URL.
    if (parsed.username || parsed.password) return null;
    return url;
  } catch {
    return null;
  }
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
