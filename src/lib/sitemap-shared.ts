/**
 * Shared helpers for the split sitemap routes.
 * Each child sitemap returns a urlset of CANONICAL, self-referencing
 * URLs only — no parameterized variants, no locale duplicates.
 */
import { HREFLANG_LOCALES, hasLocaleTwin, stripLocalePrefix } from "./seo-i18n";
import { STATIC_GUIDES } from "./static-guides";
import { isLegacyNoindexed, isRedirectedBlogPath } from "./seo-article-meta";

export const SITEMAP_BASE_URL = "https://ilwirsports.app";

export interface SitemapEntry {
  path: string;
  lastmod?: string;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: string;
  /** hreflang alternates for this URL, from buildHreflangAlternates. */
  alternates?: { hrefLang: string; href: string }[];
}

/**
 * D-343: a locale-prefixed URL (`/en-my/...`) is only a real 200 page when
 * `hasLocaleTwin` says so; every other one falls into `$locale.$sportCity`
 * and 404s. Un-prefixed canonical paths always pass.
 */
export function isSitemapEligible(path: string): boolean {
  const bare = stripLocalePrefix(path);
  return bare === (path.replace(/\/+$/, "") || "/") || hasLocaleTwin(bare);
}

export function renderUrlset(
  entries: SitemapEntry[],
  options?: { maxAgeSeconds?: number },
): Response {
  const urls = entries.filter((e) => isSitemapEligible(e.path)).map((e) =>
    [
      `  <url>`,
      `    <loc>${SITEMAP_BASE_URL}${e.path}</loc>`,
      e.lastmod ? `    <lastmod>${e.lastmod}</lastmod>` : null,
      e.changefreq ? `    <changefreq>${e.changefreq}</changefreq>` : null,
      e.priority ? `    <priority>${e.priority}</priority>` : null,
      ...(e.alternates ?? []).map(
        (a) => `    <xhtml:link rel="alternate" hreflang="${a.hrefLang}" href="${a.href}"/>`,
      ),
      `  </url>`,
    ]
      .filter(Boolean)
      .join("\n"),
  );

  const xml = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    entries.some((e) => (e.alternates?.length ?? 0) > 0)
      ? `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">`
      : `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    ...urls,
    `</urlset>`,
  ].join("\n");

  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml",
      "Cache-Control": `public, max-age=${options?.maxAgeSeconds ?? 3600}`,
    },
  });
}

export function renderSitemapUnavailable(): Response {
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<error>Temporarily unavailable</error>`,
    {
      status: 503,
      headers: {
        "Content-Type": "application/xml",
        "Cache-Control": "no-store",
        "Retry-After": "300",
      },
    },
  );
}

/** Static, canonical, indexable pages (no blog — that ships separately). */
export const STATIC_PAGE_ENTRIES: SitemapEntry[] = [
  { path: "/", changefreq: "weekly", priority: "1.0" },
  // The seven localised home pages, derived from the same list the hreflang
  // cluster uses so a locale added there appears here without a second edit.
  // Measured 2026-12-17: each answers 200 with its own html lang, is
  // self-canonical and carries no robots meta. Nothing on the site links to
  // them, so this sitemap is their only discovery path.
  ...HREFLANG_LOCALES.map((code) => ({
    path: `/${code.toLowerCase()}`,
    changefreq: "weekly" as const,
    priority: "0.8",
  })),
  { path: "/about", changefreq: "monthly", priority: "0.6" },
  { path: "/welcome", changefreq: "weekly", priority: "0.8" },
  { path: "/suppliers", changefreq: "monthly", priority: "0.6" },
  { path: "/contact", changefreq: "monthly", priority: "0.5" },
  // Trust pages (T101). Low priority, but they must be crawlable: an
  // unindexable legal page is indistinguishable from a missing one.
  { path: "/cookies", changefreq: "yearly", priority: "0.3" },
  { path: "/disclaimer", changefreq: "yearly", priority: "0.3" },
  { path: "/editorial-policy", changefreq: "yearly", priority: "0.3" },
  { path: "/faq", changefreq: "monthly", priority: "0.5" },
  { path: "/markets", changefreq: "weekly", priority: "0.9" },
  // Malaysia SEO landing pages.
  { path: "/sports-malaysia", changefreq: "weekly", priority: "0.95" },
  { path: "/sports-app-malaysia", changefreq: "weekly", priority: "0.95" },
  { path: "/muslim-sports-app", changefreq: "weekly", priority: "0.95" },
  { path: "/find-sports-partner-malaysia", changefreq: "weekly", priority: "0.90" },
  { path: "/futsal-malaysia", changefreq: "weekly", priority: "0.95" },
  { path: "/badminton-malaysia", changefreq: "weekly", priority: "0.95" },
  { path: "/padel-malaysia", changefreq: "weekly", priority: "0.95" },
  { path: "/pickleball-malaysia", changefreq: "weekly", priority: "0.95" },
  { path: "/football-malaysia", changefreq: "weekly", priority: "0.95" },
  // City-level long-tail.
  { path: "/futsal-kuala-lumpur", changefreq: "weekly", priority: "0.95" },
  { path: "/badminton-kuala-lumpur", changefreq: "weekly", priority: "0.95" },
  { path: "/football-kuala-lumpur", changefreq: "weekly", priority: "0.95" },
  { path: "/football-selangor", changefreq: "weekly", priority: "0.9" },
  { path: "/football-johor", changefreq: "weekly", priority: "0.9" },
  { path: "/badminton-petaling-jaya", changefreq: "weekly", priority: "0.95" },
  { path: "/padel-subang", changefreq: "weekly", priority: "0.95" },
  // /elite is NOT here on purpose. It is a 106-word invite-only teaser that
  // ships `noindex, follow` in its own head (measured on the deployed site,
  // 2026-12-14). Submitting a URL we tell Google to drop is the contradiction
  // this sitemap is meant to avoid; the route still works when linked.
  { path: "/discover", changefreq: "daily", priority: "0.9" },
  // /host is NOT here on purpose. It is a client-side <Navigate> stub to
  // /sessions/new, an authenticated route — it renders 324 characters of nav
  // and footer and nothing else (measured on the deployed site, 2026-09-07),
  // and its canonical points at itself. Submitting a short-link that redirects
  // into a sign-in wall is a soft-404 and it was the second thinnest URL in
  // this list. The route still works for people who follow the link.
  { path: "/play", changefreq: "weekly", priority: "0.9" },
  // Public tab hubs (FR-016-32). /deen ships only the public library and
  // FAQ to guests; personal worship data never renders without sign-in.
  { path: "/sessions", changefreq: "daily", priority: "0.9" },
  { path: "/clubs", changefreq: "weekly", priority: "0.8" },
  { path: "/deen", changefreq: "weekly", priority: "0.7" },
  { path: "/store", changefreq: "daily", priority: "0.9" },
  { path: "/shipping-returns", changefreq: "monthly", priority: "0.5" },
  { path: "/guidelines", changefreq: "monthly", priority: "0.4" },
  { path: "/privacy", changefreq: "yearly", priority: "0.3" },
  { path: "/terms", changefreq: "yearly", priority: "0.3" },
];

export const STATIC_BLOG_ENTRIES: SitemapEntry[] = [
  { path: "/blog", changefreq: "weekly", priority: "0.8" },
  // Derived from the guide registry, never hand-maintained: every STATIC_GUIDES
  // entry is a real /blog/<slug> route file, and anything still declaring
  // `noindex` is filtered out here, so this list cannot drift from the pages it
  // advertises. Packet 2G (2026-12-14) had removed all 16 guides because they
  // served noindex; that was lifted 2026-12-15 after the duplication check
  // described in seo-article-meta.ts, so they are listed again.
  ...STATIC_GUIDES.filter((g) => !isLegacyNoindexed(`/blog/${g.slug}`) && !isRedirectedBlogPath(`/blog/${g.slug}`)).map((g) => ({
    path: `/blog/${g.slug}`,
    changefreq: "monthly" as const,
    priority: "0.7",
  })),
];

