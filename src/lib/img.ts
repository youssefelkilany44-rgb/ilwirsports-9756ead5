// Image helper. Serves stored Supabase Storage objects directly.
// Storage image transformations are not enabled on this project, so no render
// URL is built anywhere (2026-12-21).
//
// Usage:
//   <img {...imgProps(url, { width: 320 })} alt="" />
//   <img {...imgProps(url, { width: 320, sizes: "(max-width: 640px) 100vw, 320px" })} alt="" />

const SUPABASE_OBJECT = "/storage/v1/object/public/";

/**
 * Storage image transformations (/storage/v1/render/image/...) are not enabled
 * on this project. Every request for one answers 403, so any URL built against
 * that path renders nothing - that is what emptied the product gallery, the
 * store cards, cart thumbnails and transactional email art.
 *
 * 2026-12-21: the render-URL builders were deleted rather than left to fail
 * and fall back. Images are served from the stored object. If a surface needs
 * a smaller file, that belongs at upload time, not at render time.
 */

export function isSupabaseStorageUrl(url: string) {
  return /\/storage\/v1\/(object|render\/image)\/public\//.test(url);
}

/**
 * Product photo URL for transactional email (receipts, reward reminders).
 * Email clients load the raw URL as-is: Supabase originals are multi-hundred
 * KB and local /store PNGs are ~2.5MB, both heavy on mobile mail. Route
 * Supabase art through the render endpoint at a mail-friendly width and
 * prefer the verified local .webp sibling for bundled /store PNGs.
 */
export function emailOptimizedImageUrl(url: string): string {
  if (!url) return url;
  // Serve the stored object. Mail clients load the URL as-is; a broken image in
  // a receipt is worse than a large one.
  return preferStaticWebp(url);
}

/**
 * Local static store images ship a pre-built `.webp` beside every `.png`
 * (verified 100% coverage under `/store/`), but the seeded product URLs point at
 * the heavy `.png` (~2.5MB vs ~300KB). Prefer the sibling `.webp` for those.
 * Scoped tightly to `/store/` so any other local PNG without a WebP is untouched.
 * Supabase URLs are optimized by the render endpoint instead and are left alone.
 */
export function preferStaticWebp(url: string): string {
  if (!url || isSupabaseStorageUrl(url)) return url;
  return /\/store\/[^?#]*\.png(\?|#|$)/i.test(url)
    ? url.replace(/\.png(\?|#|$)/i, ".webp$1")
    : url;
}

export interface ImgPropsOptions {
  /** Intrinsic CSS width in px the image will render at (used for srcset). */
  width?: number;
  /** Intrinsic CSS height — used to reduce CLS. */
  height?: number;
  /** Quality 1-100. Defaults to 70 for photos. */
  quality?: number;
  /** Server resize mode. "contain" keeps the entire uploaded avatar visible. */
  resize?: "cover" | "contain" | "fill";
  /** Optional sizes attribute. */
  sizes?: string;
  /** loading attr (default lazy). */
  loading?: "lazy" | "eager";
  /** fetchpriority attr (default auto). */
  fetchPriority?: "auto" | "high" | "low";
}

/**
 * Returns props you can spread onto an <img> tag.
 * Always sets decoding="async" and loading="lazy" by default.
 */
export function imgProps(
  url: string | null | undefined,
  opts: ImgPropsOptions = {},
): React.ImgHTMLAttributes<HTMLImageElement> {
  if (!url) return { src: "" };
  const effective = preferStaticWebp(url);
  return {
    src: effective,
    sizes: opts.sizes,
    width: opts.width,
    height: opts.height,
    loading: opts.loading ?? "lazy",
    decoding: "async",
    fetchPriority: opts.fetchPriority,
  };
}
