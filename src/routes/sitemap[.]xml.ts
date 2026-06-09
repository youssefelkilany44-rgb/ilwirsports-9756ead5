import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { SUPPORTED_SPORT_SLUGS, SUPPORTED_CITY_SLUGS } from "@/lib/seo-public.functions";
import { COUNTRIES, ALL_LOCALES, DEFAULT_LOCALE, localePathPrefix } from "@/lib/locales";

const BASE_URL = "https://ilwirsports.app";

interface SitemapEntry {
  path: string;
  lastmod?: string;
  changefreq?:
    | "always"
    | "hourly"
    | "daily"
    | "weekly"
    | "monthly"
    | "yearly"
    | "never";
  priority?: string;
}

// Static, publicly indexable pages. Auth-gated app surfaces (cart,
// checkout, my-reports, settings, admin, gallery, dynamic content behind
// login) are intentionally excluded — they're listed in robots.txt as
// Disallow.
const STATIC_ENTRIES: SitemapEntry[] = [
  { path: "/", changefreq: "weekly", priority: "1.0" },
  { path: "/markets", changefreq: "weekly", priority: "0.9" },
  // Malaysia SEO landing pages — high-intent sport+region queries.
  { path: "/sports-malaysia", changefreq: "weekly", priority: "0.95" },
  { path: "/sports-app-malaysia", changefreq: "weekly", priority: "0.95" },
  { path: "/muslim-sports-app", changefreq: "weekly", priority: "0.95" },
  { path: "/find-sports-partner-malaysia", changefreq: "weekly", priority: "0.90" },
  { path: "/futsal-malaysia", changefreq: "weekly", priority: "0.95" },
  { path: "/badminton-malaysia", changefreq: "weekly", priority: "0.95" },
  { path: "/padel-malaysia", changefreq: "weekly", priority: "0.95" },
  { path: "/pickleball-malaysia", changefreq: "weekly", priority: "0.95" },
  // City-level long-tail landing pages — near-zero competition.
  { path: "/futsal-kuala-lumpur", changefreq: "weekly", priority: "0.95" },
  { path: "/badminton-petaling-jaya", changefreq: "weekly", priority: "0.95" },
  { path: "/padel-subang", changefreq: "weekly", priority: "0.95" },
  // Blog
  { path: "/blog", changefreq: "weekly", priority: "0.8" },
  { path: "/blog/best-futsal-courts-kuala-lumpur", changefreq: "monthly", priority: "0.85" },
  { path: "/blog/padel-malaysia-2026-guide", changefreq: "monthly", priority: "0.85" },
  { path: "/blog/how-to-host-your-first-sports-session", changefreq: "monthly", priority: "0.85" },
  { path: "/blog/badminton-petaling-jaya-courts", changefreq: "monthly", priority: "0.85" },
  { path: "/blog/padel-subang-where-to-play", changefreq: "monthly", priority: "0.85" },
  { path: "/blog/sports-community-malaysia", changefreq: "monthly", priority: "0.85" },
  { path: "/blog/women-sports-malaysia", changefreq: "monthly", priority: "0.85" },
  { path: "/blog/sports-near-me-malaysia", changefreq: "monthly", priority: "0.85" },
  { path: "/elite", changefreq: "weekly", priority: "0.9" },
  { path: "/discover", changefreq: "daily", priority: "0.9" },
  { path: "/sessions/map", changefreq: "daily", priority: "0.8" },
  { path: "/host", changefreq: "weekly", priority: "0.7" },
  { path: "/guidelines", changefreq: "monthly", priority: "0.4" },
  { path: "/privacy", changefreq: "yearly", priority: "0.3" },
  { path: "/terms", changefreq: "yearly", priority: "0.3" },
  { path: "/login", changefreq: "yearly", priority: "0.3" },
  { path: "/play", changefreq: "weekly", priority: "0.9" },
];

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const entries: SitemapEntry[] = [...STATIC_ENTRIES];

        // Dynamic: publicly previewable sessions (anon-readable per RLS
        // policy "sessions read public anon"). Only sessions with a slug,
        // public visibility, scheduled status, and a start in the future
        // or recent past are worth indexing.
        try {
          const sinceIso = new Date(
            Date.now() - 1000 * 60 * 60 * 24 * 30,
          ).toISOString();
          const { data: sessions } = await supabaseAdmin
            .from("sessions")
            .select("slug, updated_at, start_at")
            .eq("visibility", "public")
            .eq("status", "scheduled")
            .not("slug", "is", null)
            .gte("start_at", sinceIso)
            .order("start_at", { ascending: true })
            .limit(2000);

          for (const s of sessions ?? []) {
            if (!s.slug) continue;
            entries.push({
              path: `/session/${s.slug}`,
              lastmod: (s.updated_at ?? s.start_at)?.slice(0, 10),
              changefreq: "daily",
              priority: "0.7",
            });
          }
        } catch (err) {
          console.error("[sitemap] failed to load sessions", err);
        }

        // Dynamic: public clubs (anon-readable per is_public = true).
        try {
          const { data: clubs } = await supabaseAdmin
            .from("clubs")
            .select("slug, updated_at")
            .eq("is_public", true)
            .not("slug", "is", null)
            .limit(2000);
          for (const c of clubs ?? []) {
            if (!c.slug) continue;
            entries.push({
              path: `/club/${c.slug}`,
              lastmod: c.updated_at?.slice(0, 10),
              changefreq: "weekly",
              priority: "0.8",
            });
          }
        } catch (err) {
          console.error("[sitemap] failed to load clubs", err);
        }

        // Dynamic: public tournaments.
        try {
          const { data: tournaments } = await supabaseAdmin
            .from("tournaments")
            .select("id, updated_at")
            .eq("is_public", true)
            .limit(1000);
          for (const t of tournaments ?? []) {
            entries.push({
              path: `/tournament/${t.id}`,
              lastmod: t.updated_at?.slice(0, 10),
              changefreq: "weekly",
              priority: "0.75",
            });
          }
        } catch (err) {
          console.error("[sitemap] failed to load tournaments", err);
        }

        // Dynamic: public athlete profiles.
        try {
          const { data: profiles } = await supabaseAdmin
            .from("profiles")
            .select("username, updated_at")
            .eq("is_public", true)
            .not("username", "is", null)
            .limit(2000);
          for (const p of profiles ?? []) {
            if (!p.username) continue;
            entries.push({
              path: `/u/${p.username}`,
              lastmod: p.updated_at?.slice(0, 10),
              changefreq: "weekly",
              priority: "0.7",
            });
          }
        } catch (err) {
          console.error("[sitemap] failed to load profiles", err);
        }

        // Parameterized city × sport combos (long-tail) — Malaysia legacy.
        const staticPaths = new Set(STATIC_ENTRIES.map((e) => e.path));
        for (const sport of SUPPORTED_SPORT_SLUGS) {
          for (const city of SUPPORTED_CITY_SLUGS) {
            const path = `/${sport}-${city}`;
            if (staticPaths.has(path)) continue;
            entries.push({ path, changefreq: "weekly", priority: "0.85" });
          }
        }

        // Global locale × sport × city matrix.
        // For each country, emit `/{lang-COUNTRY}/{sport}-{city}` for every
        // supported language and for every sport×city combination defined
        // in the country profile. This is the SEO backbone for worldwide
        // discovery (Kuala Lumpur, London, Dubai, Istanbul, Tokyo, …).
        for (const country of COUNTRIES) {
          for (const lang of country.supportedLangs) {
            const prefix = localePathPrefix({
              code: `${lang}-${country.country}`,
              lang, country: country.country,
              dir: lang === "ar" ? "rtl" : "ltr",
              ogLocale: `${lang}_${country.country}`,
              currency: country.currency, label: "", flag: country.flag,
            });
            entries.push({ path: `${prefix}`, changefreq: "weekly", priority: "0.9" });
            for (const sport of country.sports) {
              for (const city of country.cities) {
                entries.push({ path: `${prefix}/${sport}-${city}`, changefreq: "weekly", priority: "0.85" });
              }
            }
          }
        }

        // hreflang alternates: emit one <xhtml:link> per supported global
        // locale. For locale-prefixed URLs we point each alternate at the
        // equivalent locale prefix; for legacy URLs we point all alternates
        // at the same URL (valid per Google's hreflang spec).
        const GLOBAL_ALTERNATES = ALL_LOCALES.map((l) => ({ hreflang: l.code, prefix: localePathPrefix(l) }));
        const DEFAULT_PREFIX = localePathPrefix(DEFAULT_LOCALE);

        function altsFor(path: string): string {
          const match = GLOBAL_ALTERNATES.find((a) => path.startsWith(a.prefix + "/") || path === a.prefix);
          if (!match) {
            return GLOBAL_ALTERNATES
              .map((a) => `    <xhtml:link rel="alternate" hreflang="${a.hreflang}" href="${BASE_URL}${path}" />`)
              .concat(`    <xhtml:link rel="alternate" hreflang="x-default" href="${BASE_URL}${path}" />`)
              .join("\n");
          }
          const tail = path.slice(match.prefix.length);
          return GLOBAL_ALTERNATES
            .map((a) => `    <xhtml:link rel="alternate" hreflang="${a.hreflang}" href="${BASE_URL}${a.prefix}${tail}" />`)
            .concat(`    <xhtml:link rel="alternate" hreflang="x-default" href="${BASE_URL}${DEFAULT_PREFIX}${tail}" />`)
            .join("\n");
        }

        const urls = entries.map((e) => {
          const loc = `${BASE_URL}${e.path}`;
          return [
            `  <url>`,
            `    <loc>${loc}</loc>`,
            e.lastmod ? `    <lastmod>${e.lastmod}</lastmod>` : null,
            e.changefreq ? `    <changefreq>${e.changefreq}</changefreq>` : null,
            e.priority ? `    <priority>${e.priority}</priority>` : null,
            altsFor(e.path),
            `  </url>`,
          ]
            .filter(Boolean)
            .join("\n");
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
