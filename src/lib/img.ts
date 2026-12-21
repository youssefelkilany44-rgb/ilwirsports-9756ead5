// Responsive image helper. Supports Supabase Storage render transforms
// (https://supabase.com/docs/guides/storage/image-transformations) and falls
// back gracefully for arbitrary URLs.
//
// Usage:
//   <img {...imgProps(url, { width: 320 })} alt="" />
//   <img {...imgProps(url, { width: 320, sizes: "(max-width: 640px) 100vw, 320px" })} alt="" />

const SUPABASE_RENDER = "/storage/v1/render/image/public/";
const SUPABASE_OBJECT = "/storage/v1/object/public/";

/**
 * Image transformations are a per-tenant Supabase feature. Where it is not
 * enabled the render endpoint answers 403 FeatureNotEnabled, so every request
 * for a transformed image fails while the object itself is fine. We discover
 * that at the first failure (see SmartImage) and then stop asking for the rest
 * of the session. It is a flag and not a constant so the day the add-on is
 * enabled, nothing here needs changing: the first render simply succeeds.
 */
let supabaseTransformsDisabled = false;

export function areSupabaseImageTransformsDisabled() {
  return supabaseTransformsDisabled;
}

export function disableSupabaseImageTransforms() {
  supabaseTransformsDisabled = true;
}

/**
 * Cache-busting marker appended to every render-endpoint URL.
 *
 * Why: product images have been re-uploaded to the SAME storage path when
 * they were upgraded to higher resolution (e.g. the duas artwork at
 * products/af7fc8ea-duas-promo-1600x2000.webp went 640x800 -> 1600x2000 on
 * 2026-11-24). Supabase edge POPs and browser caches key derived renditions
 * by exact URL, so users kept being served the old low-res renditions
 * (observed live: 640x800 for a width=750 request, 389x487 for width=480)
 * while the stored original was already HD. Unknown query params pass
 * through to the render service untouched, so `v` mints fresh cache keys
 * without changing the rendition. Bump this when an image is ever replaced
 * at an existing path — new uploads should always use fresh paths instead.
 */
export const SUPABASE_IMG_CONTENT_VERSION = "20261205";

export type ImgFormat = "origin" | "webp" | "avif";

export function isSupabaseStorageUrl(url: string) {
  return /\/storage\/v1\/(object|render\/image)\/public\//.test(url);
}

/**
 * Rewrite a Supabase storage URL to use the render endpoint with width/quality
 * (returns WebP automatically when supported by the requesting browser).
 */
export function transformSupabaseImage(
  url: string,
  opts: {
    width?: number;
    height?: number;
    quality?: number;
    resize?: "cover" | "contain" | "fill";
  } = {},
) {
  if (!url || supabaseTransformsDisabled || !isSupabaseStorageUrl(url)) return url;
  const u = new URL(url, typeof window !== "undefined" ? window.location.origin : "https://x");
  // Swap object/public -> render/image/public
  u.pathname = u.pathname.replace(SUPABASE_OBJECT, SUPABASE_RENDER);
  if (opts.width) u.searchParams.set("width", String(Math.round(opts.width)));
  if (opts.height) u.searchParams.set("height", String(Math.round(opts.height)));
  if (opts.quality) u.searchParams.set("quality", String(opts.quality));
  if (opts.resize) u.searchParams.set("resize", opts.resize);
  u.searchParams.set("v", SUPABASE_IMG_CONTENT_VERSION);
  return u.toString();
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
  if (isSupabaseStorageUrl(url)) {
    return transformSupabaseImage(url, { width: 1000, quality: 80, resize: "contain" });
  }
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

const DPR_STEPS = [1, 2];

/** Build a srcset string at 1x/2x for a given base width. */
export function buildSrcSet(
  url: string,
  width: number,
  quality = 70,
  opts?: { height?: number; resize?: "cover" | "contain" | "fill" },
) {
  if (!isSupabaseStorageUrl(url)) return undefined;
  return DPR_STEPS.map(
    (d) => `${transformSupabaseImage(url, {
      width: width * d,
      height: opts?.height ? opts.height * d : undefined,
      resize: opts?.resize,
      quality,
    })} ${d}x`,
  ).join(", ");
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
  const width = opts.width;
  const quality = opts.quality ?? 70;
  const effective = preferStaticWebp(url);
  const transform = { width, height: opts.resize ? opts.height : undefined, resize: opts.resize, quality };
  const base = width ? transformSupabaseImage(effective, transform) : effective;
  const srcSet = width ? buildSrcSet(effective, width, quality, { height: transform.height, resize: transform.resize }) : undefined;
  return {
    src: base,
    srcSet,
    sizes: opts.sizes,
    width: opts.width,
    height: opts.height,
    loading: opts.loading ?? "lazy",
    decoding: "async",
    fetchPriority: opts.fetchPriority,
  };
}
