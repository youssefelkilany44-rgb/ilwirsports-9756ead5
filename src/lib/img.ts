// Responsive image helper. Supports Supabase Storage render transforms
// (https://supabase.com/docs/guides/storage/image-transformations) and falls
// back gracefully for arbitrary URLs.
//
// Usage:
//   <img {...imgProps(url, { width: 320 })} alt="" />
//   <img {...imgProps(url, { width: 320, sizes: "(max-width: 640px) 100vw, 320px" })} alt="" />

const SUPABASE_RENDER = "/storage/v1/render/image/public/";
const SUPABASE_OBJECT = "/storage/v1/object/public/";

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
  opts: { width?: number; height?: number; quality?: number; resize?: "cover" | "contain" | "fill" } = {},
) {
  if (!url || !isSupabaseStorageUrl(url)) return url;
  const u = new URL(url, typeof window !== "undefined" ? window.location.origin : "https://x");
  // Swap object/public -> render/image/public
  u.pathname = u.pathname.replace(SUPABASE_OBJECT, SUPABASE_RENDER);
  if (opts.width) u.searchParams.set("width", String(Math.round(opts.width)));
  if (opts.height) u.searchParams.set("height", String(Math.round(opts.height)));
  if (opts.quality) u.searchParams.set("quality", String(opts.quality));
  if (opts.resize) u.searchParams.set("resize", opts.resize);
  return u.toString();
}

const DPR_STEPS = [1, 2];

/** Build a srcset string at 1x/2x for a given base width. */
export function buildSrcSet(url: string, width: number, quality = 70) {
  if (!isSupabaseStorageUrl(url)) return undefined;
  return DPR_STEPS.map(
    (d) => `${transformSupabaseImage(url, { width: width * d, quality })} ${d}x`,
  ).join(", ");
}

export interface ImgPropsOptions {
  /** Intrinsic CSS width in px the image will render at (used for srcset). */
  width?: number;
  /** Intrinsic CSS height — used to reduce CLS. */
  height?: number;
  /** Quality 1-100. Defaults to 70 for photos. */
  quality?: number;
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
  const base = width ? transformSupabaseImage(url, { width, quality }) : url;
  const srcSet = width ? buildSrcSet(url, width, quality) : undefined;
  return {
    src: base,
    srcSet,
    sizes: opts.sizes,
    width: opts.width,
    height: opts.height,
    loading: opts.loading ?? "lazy",
    decoding: "async",
    // @ts-expect-error — DOM property is lowercase but React accepts both
    fetchpriority: opts.fetchPriority,
  };
}
