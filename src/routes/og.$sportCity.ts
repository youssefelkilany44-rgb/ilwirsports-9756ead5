/**
 * Dynamic OG image generator — /og/[sport]-[city].svg
 *
 * Renders a unique branded share image per sport × city combo without
 * the cost of pre-generating hundreds of PNGs. Served as SVG with long
 * cache headers; consumed by `og:image` / `twitter:image` on the
 * `/$sportCity` landing route.
 */
import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { parseSportCitySlug, slugToCityName, slugToSportName } from "@/lib/seo-public.functions";
import { ukSportAccent } from "@/lib/uk-seo";

function esc(s: string) {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!,
  );
}

export const Route = createFileRoute("/og/$sportCity")({
  server: {
    handlers: {
      GET: ({ params }) => {
        const parsed = parseSportCitySlug(params.sportCity);
        const sportSlug = parsed?.sportSlug ?? params.sportCity.split("-")[0] ?? "sports";
        const citySlug = parsed?.citySlug ?? params.sportCity.split("-").slice(1).join("-") ?? "";
        const sport = slugToSportName(sportSlug);
        const city = citySlug ? slugToCityName(citySlug) : "UK";
        const { from, to, emoji } = ukSportAccent(sportSlug);

        const title = `${sport} in ${city}`;
        const subtitle = "Sessions · Clubs · Hosts";
        const brand = "ILWIR SPORTS";

        const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${from}"/>
      <stop offset="100%" stop-color="${to}"/>
    </linearGradient>
    <radialGradient id="glow" cx="80%" cy="20%" r="60%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.25"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#glow)"/>
  <g font-family="'Inter','Helvetica Neue',Arial,sans-serif" fill="#ffffff">
    <text x="80" y="120" font-size="22" font-weight="700" letter-spacing="6" opacity="0.85">${esc(brand)}</text>
    <text x="80" y="170" font-size="20" font-weight="500" opacity="0.7">UK · ${esc(city)}</text>
    <text x="80" y="360" font-size="92" font-weight="800">${esc(title)}</text>
    <text x="80" y="420" font-size="32" font-weight="500" opacity="0.85">${esc(subtitle)}</text>
    <text x="80" y="560" font-size="22" font-weight="600" opacity="0.8">ilwirsports.app/${esc(sportSlug)}-${esc(citySlug)}</text>
    <text x="1040" y="200" font-size="180" text-anchor="middle">${emoji}</text>
  </g>
</svg>`;

        return new Response(svg, {
          headers: {
            "Content-Type": "image/svg+xml; charset=utf-8",
            "Cache-Control": "public, max-age=86400, s-maxage=604800, immutable",
          },
        });
      },
    },
  },
});
