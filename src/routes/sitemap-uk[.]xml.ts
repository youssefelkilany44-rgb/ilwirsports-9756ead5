/**
 * Sitemap child — UK city × sport landing pages with hreflang
 * alternates so Google can discover and index the en-GB matrix faster.
 *
 * Uses xhtml:link rel="alternate" entries per URL (x-default + en-GB +
 * en) as recommended by Google for hreflang-in-sitemap.
 */
import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { SITEMAP_BASE_URL } from "@/lib/sitemap-shared";
import { ukSportCityCombos } from "@/lib/uk-seo";

export const Route = createFileRoute("/sitemap-uk.xml")({
  server: {
    handlers: {
      GET: () => {
        const today = new Date().toISOString().slice(0, 10);
        const combos = ukSportCityCombos();

        const urls = combos.map(({ sport, city }) => {
          const path = `/${sport}-${city}`;
          const loc = `${SITEMAP_BASE_URL}${path}`;
          return [
            `  <url>`,
            `    <loc>${loc}</loc>`,
            `    <lastmod>${today}</lastmod>`,
            `    <changefreq>weekly</changefreq>`,
            `    <priority>0.85</priority>`,
            `    <xhtml:link rel="alternate" hreflang="en-GB" href="${loc}"/>`,
            `    <xhtml:link rel="alternate" hreflang="en" href="${loc}"/>`,
            `    <xhtml:link rel="alternate" hreflang="x-default" href="${loc}"/>`,
            `  </url>`,
          ].join("\n");
        });

        const xml = [
          `<?xml version="1.0" encoding="UTF-8"?>`,
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">`,
          ...urls,
          `</urlset>`,
        ].join("\n");

        return new Response(xml, {
          headers: {
            "Content-Type": "application/xml",
            "Cache-Control": "public, max-age=3600",
          },
        });
      },
    },
  },
});
