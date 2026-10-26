/**
 * Country hub server fn — feeds /country/$code with sports that have
 * real content (articles, sessions or clubs) in that country. Content-
 * gated: returns hasContent=false when the country has nothing, so the
 * route can 404 instead of advertising a thin page.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { SPORTS, COUNTRIES, getCountry } from "@/lib/seo-taxonomy";
import { excludesNonIndexableSessionArticles } from "@/lib/session-article/visibility";

export interface CountryHubPayload {
  country: { code: string; name: string };
  sports: Array<{
    slug: string;
    name: string;
    articles: number;
    cities: Array<{ slug: string; name: string; sessions: number }>;
  }>;
  recentArticles: Array<{
    slug: string;
    title: string;
    sport_slug: string | null;
    city: string | null;
    published_at: string | null;
  }>;
  hasContent: boolean;
}

export const getCountryHub = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ code: z.string().min(2).max(8) }).parse(d))
  .handler(async ({ data }): Promise<CountryHubPayload | null> => {
    const country = getCountry(data.code.toUpperCase());
    if (!country) return null;
    const nowIso = new Date().toISOString();

    const [articlesRes, sessionsRes] = await Promise.all([
      supabaseAdmin
        .from("articles")
        .select("slug, title, sport_slug, city, published_at")
        .eq("country_code", country.code)
        .in("status", ["published", "scheduled"])
        .lte("published_at", nowIso)
        .or(excludesNonIndexableSessionArticles)
        .order("published_at", { ascending: false })
        .limit(200),
      supabaseAdmin
        .from("sessions")
        .select("city, sport_id, sports(name)")
        .eq("visibility", "public")
        .eq("country_code", country.code)
        .gte("start_at", nowIso)
        .limit(500),
    ]);

    const articles = articlesRes.data ?? [];
    const sessions = (sessionsRes.data ?? []) as any[];

    const sportsAgg = new Map<
      string,
      { name: string; articles: number; cities: Map<string, number> }
    >();
    for (const sport of SPORTS) {
      sportsAgg.set(sport.slug, { name: sport.name, articles: 0, cities: new Map() });
    }

    for (const a of articles) {
      if (!a.sport_slug) continue;
      const bucket = sportsAgg.get(a.sport_slug);
      if (!bucket) continue;
      bucket.articles += 1;
      if (a.city) bucket.cities.set(a.city, bucket.cities.get(a.city) ?? 0);
    }

    for (const s of sessions) {
      const sportName = s.sports?.name?.toLowerCase();
      const sportDef = SPORTS.find((sp) => sp.name.toLowerCase() === sportName);
      if (!sportDef || !s.city) continue;
      const bucket = sportsAgg.get(sportDef.slug)!;
      const citySlug = String(s.city)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
      bucket.cities.set(citySlug, (bucket.cities.get(citySlug) ?? 0) + 1);
    }

    const sports = [...sportsAgg.entries()]
      .map(([slug, v]) => ({
        slug,
        name: v.name,
        articles: v.articles,
        cities: [...v.cities.entries()]
          .map(([cslug, sessions]) => ({ slug: cslug, name: cslug.replace(/-/g, " "), sessions }))
          .sort((a, b) => b.sessions - a.sessions)
          .slice(0, 12),
      }))
      .filter((s) => s.articles > 0 || s.cities.length > 0)
      .sort((a, b) => b.articles + b.cities.length - (a.articles + a.cities.length));

    return {
      country: { code: country.code, name: country.name },
      sports,
      recentArticles: articles.slice(0, 8),
      hasContent: sports.length > 0,
    };
  });

export const listCountries = createServerFn({ method: "GET" }).handler(async () =>
  COUNTRIES.map((c) => ({ code: c.code, name: c.name })),
);
