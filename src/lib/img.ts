// Image helper. Serves stored Supabase Storage objects directly.
// Storage image transformations are not enabled on this project, so no render
// URL is built anywhere.
//
// Usage:
//   <img {...imgProps(url, { width: 320 })} alt="" />
//   <img {...imgProps(url, { width: 320, sizes: "(max-width: 640px) 100vw, 320px" })} alt="" />

import { bundledStoreLadderSrcSet } from "@/lib/store-media-ladder";

const SUPABASE_OBJECT = "/storage/v1/object/public/";

export function isSupabaseStorageUrl(url: string) {
  return /\/storage\/v1\/(object|render\/image)\/public\//.test(url);
}

export function emailOptimizedImageUrl(url: string): string {
  if (!url) return url;
  return preferStaticWebp(url);
}

/**
 * Local static store images ship a pre-built `.webp` beside every `.png`
 * (verified 100% coverage under `/store/`), but the seeded product URLs point at
 * the heavy `.png` (~2.5MB vs ~300KB). Prefer the sibling `.webp` for those.
 * Scoped tightly to `/store/` so any other local PNG without a WebP is untouched.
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
  // The four bundled /store masters have pre-generated width rungs beside them
  // (320/480/640/960 WebP + AVIF, 1254 full WebP), so responsive selection is
  // real files, not a resize endpoint. Every other URL keeps a single source.
  // Resolve the ladder from the original URL: its rungs are named after the
  // PNG master, not after the .webp sibling `effective` points at.
  const ladderSrcSet = bundledStoreLadderSrcSet(url, "webp");
  return {
    src: effective,
    ...(ladderSrcSet ? { srcSet: ladderSrcSet } : {}),
    sizes: opts.sizes,
    width: opts.width,
    height: opts.height,
    loading: opts.loading ?? "lazy",
    decoding: "async",
    fetchPriority: opts.fetchPriority,
  };
}
