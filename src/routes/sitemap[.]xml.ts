/**
 * Sitemap INDEX — points at the per-section child sitemaps.
 *
 * Child sitemaps:
 *   /sitemap-pages.xml     — static, canonical landing/marketing pages
 *   /sitemap-clubs.xml     — public clubs
 *   /sitemap-sessions.xml  — public, scheduled sessions with a slug
 *   /sitemap-blog.xml      — blog posts
 *
 * The previous monolithic sitemap shipped a locale × sport × city
 * matrix plus every legacy `/{sport}-{city}` combination. Those URLs
 * were the primary cause of the ~1.5k "Crawled — currently not
 * indexed" / "Duplicate" exclusions in Search Console: they were
 * non-canonical variants of the same handful of landing pages. We now
 * advertise only canonical, self-referencing URLs.
 */
import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";

const BASE_URL = "https://ilwirsports.app";

const CHILDREN = [
  "/sitemap-pages.xml",
  "/sitemap-clubs.xml",
  "/sitemap-sessions.xml",
  "/sitemap-blog.xml",
  "/sitemap-articles.xml",
  "/sitemap-sports.xml",
  "/sitemap-products.xml",
  "/sitemap-venues.xml",
  "/sitemap-uk.xml",
];

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const today = new Date().toISOString().slice(0, 10);
        const xml = [
          `<?xml version="1.0" encoding="UTF-8"?>`,
          `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
          ...CHILDREN.map(
            (p) =>
              `  <sitemap>\n    <loc>${BASE_URL}${p}</loc>\n    <lastmod>${today}</lastmod>\n  </sitemap>`,
          ),
          `</sitemapindex>`,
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
