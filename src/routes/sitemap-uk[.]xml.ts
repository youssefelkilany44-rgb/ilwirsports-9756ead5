/**
 * Sitemap child — UK city × sport landing pages with hreflang
 * alternates so Google can discover and index the en-GB matrix faster.
 *
 * Uses xhtml:link rel="alternate" entries per URL (x-default + en-GB +
 * en) as recommended by Google for hreflang-in-sitemap.
 */
import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
export const Route = createFileRoute("/sitemap-uk.xml")({
  server: {
    handlers: {
      GET: () => {
        const xml = [
          `<?xml version="1.0" encoding="UTF-8"?>`,
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
          `</urlset>`,
        ].join("\n");

        return new Response(xml, {
          headers: {
            "Content-Type": "application/xml",
            "Cache-Control": "public, max-age=300",
            "X-Robots-Tag": "noindex",
          },
        });
      },
    },
  },
});
