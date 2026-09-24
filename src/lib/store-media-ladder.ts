import { PRODUCT_URL_ORIGIN } from "@/lib/product-urls";

// Only these bundled sources have all four generated AVIF/WebP rungs.
const BUNDLED_LADDER_IMAGES = new Set([
  "signal-jersey",
  "match-kit",
  "complete-player-system",
  "system-accessories",
]);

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
