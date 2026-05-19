/**
 * Server-only fallback OG/Twitter share card.
 *
 * Used when any premium OG endpoint can't render its bespoke card
 * (database timeout, signature failure, malformed input). Returns a
 * cinematic, brand-safe SVG at 1200×630 so WhatsApp / iMessage /
 * Twitter / Telegram / LinkedIn always have *something* to render —
 * never a broken-image icon, never empty.
 *
 * Returned with HTTP 200 + a *short* cache TTL so the next request
 * (once the underlying issue is resolved) can pick up the real card.
 */

const FALLBACK_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0a1612"/>
      <stop offset="100%" stop-color="#020604"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="40%" r="65%">
      <stop offset="0%" stop-color="#10b981" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="#10b981" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="gold" cx="80%" cy="85%" r="50%">
      <stop offset="0%" stop-color="#d4a24c" stop-opacity="0.35"/>
      <stop offset="100%" stop-color="#d4a24c" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#glow)"/>
  <rect width="1200" height="630" fill="url(#gold)"/>
  <g font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" fill="#f5f1e8" text-anchor="middle">
    <text x="600" y="220" font-size="22" letter-spacing="10" fill="#7fc8a9" font-weight="700">ILWIR · SPORTS</text>
    <text x="600" y="330" font-size="76" font-weight="800">No Ego. Just ILWIR.</text>
    <text x="600" y="400" font-size="26" fill="#cbd5d1">Premium · Prayer-aware · Global</text>
    <text x="600" y="540" font-size="20" letter-spacing="6" fill="#d4a24c" font-weight="700">ILWIRSPORTS.APP</text>
  </g>
</svg>`;

const FALLBACK_HEADERS = {
  "content-type": "image/svg+xml; charset=utf-8",
  // Short cache so a transient DB blip doesn't pin the fallback for hours.
  "cache-control": "public, max-age=60, s-maxage=60",
  "x-ilwir-og-fallback": "1",
};

export function fallbackOgResponse(): Response {
  return new Response(FALLBACK_SVG, { status: 200, headers: FALLBACK_HEADERS });
}

/**
 * Wrap an OG SVG-builder so any throw / timeout falls back to the
 * branded card instead of returning a 500 (which crawlers cache as a
 * broken preview for days).
 *
 * `timeoutMs` caps DB / lookup latency — many crawlers abandon OG
 * fetches after ~3s, so we race the work against a hard deadline.
 */
export async function withOgFallback(
  build: () => Promise<string>,
  opts: { timeoutMs?: number; cacheControl?: string } = {},
): Promise<Response> {
  const timeoutMs = opts.timeoutMs ?? 2500;
  try {
    const svg = await Promise.race([
      build(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("og-timeout")), timeoutMs),
      ),
    ]);
    return new Response(svg, {
      status: 200,
      headers: {
        "content-type": "image/svg+xml; charset=utf-8",
        "cache-control": opts.cacheControl ?? "public, max-age=300, s-maxage=900",
      },
    });
  } catch (err) {
    if (typeof console !== "undefined") {
      console.warn("[og] falling back:", err instanceof Error ? err.message : err);
    }
    return fallbackOgResponse();
  }
}
