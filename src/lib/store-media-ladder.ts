import { PRODUCT_URL_ORIGIN } from "@/lib/product-urls";

// Only these bundled sources have all four generated AVIF/WebP rungs.
const BUNDLED_LADDER_IMAGES = new Set([
  "signal-jersey",
  "match-kit",
  "complete-player-system",
  "system-accessories",
]);

/** Widths generated beside each bundled ladder master (never upscaled). */
export const BUNDLED_LADDER_WIDTHS = [320, 480, 640, 960] as const;

export function isBundledStoreLadderImage(value: string | null | undefined): boolean {
  if (!value || value.startsWith("//")) return false;
  try {
    const relative = value.startsWith("/") && !value.startsWith("//");
    if (!relative && !/^https:\/\//i.test(value)) return false;
    const url = new URL(value, PRODUCT_URL_ORIGIN);
    if (url.origin !== PRODUCT_URL_ORIGIN) return false;
    const match = /^\/store\/ilwir-home-kit\/([a-z-]+)\.png$/.exec(url.pathname);
    return !!match && BUNDLED_LADDER_IMAGES.has(match[1]);
  } catch {
    return false;
  }
}

/**
 * Responsive srcSet for a bundled /store ladder image, or null for any other
 * URL. Every rung is a real file shipped beside the PNG master (the same set
 * the product gallery serves), so a phone can download a 320-960px WebP
 * instead of the 1254px master. The top rung is the full-size WebP only,
 * because no full-size AVIF exists.
 */
export function bundledStoreLadderSrcSet(
  value: string | null | undefined,
  fmt: "webp" | "avif" = "webp",
): string | null {
  if (!isBundledStoreLadderImage(value)) return null;
  const url = value as string;
  const parts = BUNDLED_LADDER_WIDTHS.map(
    (w) => `${url.replace(/\.png(\?|#|$)/i, `-${w}.${fmt}$1`)} ${w}w`,
  );
  if (fmt === "webp") parts.push(`${url.replace(/\.png(\?|#|$)/i, ".webp$1")} 1254w`);
  return parts.join(", ");
}
