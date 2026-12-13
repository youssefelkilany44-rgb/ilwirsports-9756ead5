/**
 * Sport hub server fns — feed the /sports/$sport and
 * /sports/$sport/$city routes with cities, sessions, clubs and articles.
 *
 * Content-gated: routes 404 when nothing real backs the hub, so we
 * never advertise thin pages to crawlers.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getSport, citySlug } from "@/lib/seo-taxonomy";
import { excludesNonIndexableSessionArticles } from "@/lib/session-article/visibility";
import { isCityHubIndexable } from "@/lib/sport-hub-indexable";
import { isSubstantialClub } from "@/lib/club-seo-substance";

/**
 * Whether a city tuple survives into sitemap-sports.xml.
 *
 * The sitemap and the city page used to answer this with two different
 * comparisons, so /sports/football/kuala-lumpur and /sports/football/wangsa-maju
 * were submitted while their pages shipped `noindex, follow`. Both now ask
 * isCityHubIndexable, and sport-hub-sitemap-parity.test.ts asserts the two
 * answers are equal for every count combination that matters.
 */
export function citySurvivesCoverageFilter(counts: { sessions: number; clubs: number }): boolean {
  return isCityHubIndexable(counts);
}

const HUB_READ_ERROR = "Unable to load sport hub data. Please try again.";

export interface SportHubPayload {
  sport: { slug: string; name: string };
  cities: Array<{ name: string; slug: string; sessions: number; clubs: number }>;
  recentSessions: Array<{
    id: string;
    slug: string | null;
    title: string;
    start_at: string;
    city: string | null;
    venue_name: string | null;
  }>;
  topClubs: Array<{
    id: string;
    slug: string;
    name: string;
    city: string | null;
    member_count: number | null;
  }>;
  articles: Array<{
    slug: string;
    title: string;
    excerpt: string | null;
    published_at: string | null;
    hero_url: string | null;
  }>;
  hasContent: boolean;
}

export const getSportHub = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ sport: z.string() }).parse(d))
  .handler(async ({ data }): Promise<SportHubPayload | null> => {
    const sport = getSport(data.sport);
    if (!sport) return null;

    const sportRes = await supabaseAdmin
      .from("sports")
      .select("id, name")
      .ilike("name", sport.name)
      .maybeSingle();
    if (sportRes.error) throw new Error(HUB_READ_ERROR);
    const sportRow = sportRes.data;
    const sportId = (sportRow?.id as string | undefined) ?? null;

    const [sessionsRes, clubsRes, articlesRes] = await Promise.all([
      sportId
        ? supabaseAdmin
            .from("sessions")
            .select("id, slug, title, start_at, city, venue_name")
            .eq("visibility", "public")
            .eq("status", "scheduled")
            .eq("sport_id", sportId)
            .gte("start_at", new Date().toISOString())
            .order("start_at", { ascending: true })
            .limit(20)
        : Promise.resolve({ data: [] as any[], error: null }),
      sportId
        ? supabaseAdmin
            .from("clubs")
            .select("id, slug, name, city, region, member_count")
            .eq("is_public", true)
            .eq("sport_id", sportId)
            .order("member_count", { ascending: false, nullsFirst: false })
            .limit(20)
        : Promise.resolve({ data: [] as any[], error: null }),
      supabaseAdmin
        .from("articles")
        .select("slug, title, excerpt, published_at, hero_url, city")
        .eq("status", "published")
        .eq("sport_slug", sport.slug)
        .or(excludesNonIndexableSessionArticles)
        .order("published_at", { ascending: false, nullsFirst: false })
        .limit(12),
    ]);

    if (sessionsRes.error || clubsRes.error || articlesRes.error) {
      throw new Error(HUB_READ_ERROR);
    }

    const sessions = sessionsRes.data ?? [];
    const clubs = clubsRes.data ?? [];
    const articles = articlesRes.data ?? [];

    const cityMap = new Map<string, { sessions: number; clubs: number }>();
    for (const s of sessions) {
      if (!s.city) continue;
      const k = s.city;
      const e = cityMap.get(k) ?? { sessions: 0, clubs: 0 };
      e.sessions++;
      cityMap.set(k, e);
    }
    for (const c of clubs) {
      const k = (c.city ?? c.region) as string | null;
      if (!k) continue;
      const e = cityMap.get(k) ?? { sessions: 0, clubs: 0 };
      e.clubs++;
      cityMap.set(k, e);
    }
    const cities = Array.from(cityMap.entries())
      .map(([name, v]) => ({ name, slug: citySlug(name), ...v }))
      .filter((c) => c.slug)
      .sort((a, b) => b.sessions + b.clubs - (a.sessions + a.clubs))
      .slice(0, 18);

    const topClubs = clubs.slice(0, 8).map((c: any) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      city: c.city ?? c.region ?? null,
      member_count: c.member_count ?? null,
    }));

    const hasContent = sessions.length > 0 || clubs.length > 0 || articles.length > 0;

    return {
      sport: { slug: sport.slug, name: sport.name },
      cities,
      recentSessions: sessions.slice(0, 10),
      topClubs,
      articles: articles.map((a: any) => ({
        slug: a.slug,
        title: a.title,
        excerpt: a.excerpt,
        published_at: a.published_at,
        hero_url: a.hero_url,
      })),
      hasContent,
    };
  });

export interface SportCityHubPayload extends SportHubPayload {
  city: { name: string; slug: string };
  /**
   * True only when the hub has content SPECIFIC to this city (sessions, clubs,
   * or a city-scoped article). False when the page is backed solely by
   * city-less national articles — a thin/duplicate page that must be noindexed.
   */
  indexable: boolean;
}

function isIndexableCitySlug(slug: string | null): slug is string {
  if (!slug || slug.length < 2 || slug.length > 64) return false;
  // Reject obvious corrupted/free-text database values before they become
  // crawlable URLs. Legitimate city names never need long repeated runs.
  return !/([a-z0-9])\1{5,}/.test(slug);
}

export const getSportCityHub = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ sport: z.string(), city: z.string() }).parse(d))
  .handler(async ({ data }): Promise<SportCityHubPayload | null> => {
    const sport = getSport(data.sport);
    if (!sport) return null;
    const wantedCitySlug = citySlug(data.city);
    if (!wantedCitySlug) return null;

    const sportRes = await supabaseAdmin
      .from("sports")
      .select("id, name")
      .ilike("name", sport.name)
      .maybeSingle();
    if (sportRes.error) throw new Error(HUB_READ_ERROR);
    const sportRow = sportRes.data;
    const sportId = (sportRow?.id as string | undefined) ?? null;
    if (!sportId) return null;

    // Find the canonical city name by scanning sessions+clubs whose
    // citySlug() matches. Avoids brittle exact-string equality.
    const [sessAll, clubAll, articlesRes] = await Promise.all([
      supabaseAdmin
        .from("sessions")
        .select("id, slug, title, start_at, city, venue_name")
        .eq("visibility", "public")
        .eq("status", "scheduled")
        .eq("sport_id", sportId)
        .gte("start_at", new Date().toISOString())
        .order("start_at", { ascending: true })
        .limit(200),
      supabaseAdmin
        .from("clubs")
        .select("id, slug, name, city, region, member_count, description, listing_kind, verified")
        .eq("is_public", true)
        .eq("sport_id", sportId)
        .order("member_count", { ascending: false, nullsFirst: false })
        .limit(200),
      supabaseAdmin
        .from("articles")
        .select("slug, title, excerpt, published_at, hero_url, city")
        .eq("status", "published")
        .eq("sport_slug", sport.slug)
        .or(excludesNonIndexableSessionArticles)
        .order("published_at", { ascending: false, nullsFirst: false })
        .limit(50),
    ]);

    if (sessAll.error || clubAll.error || articlesRes.error) {
      throw new Error(HUB_READ_ERROR);
    }

    const matchCity = (s: string | null) => !!s && citySlug(s) === wantedCitySlug;
    const recentSessions = (sessAll.data ?? []).filter((s) => matchCity(s.city)).slice(0, 20);
    const clubs = (clubAll.data ?? [])
      .filter((c) => matchCity(c.city) || matchCity(c.region))
      .slice(0, 20);
    const articles = (articlesRes.data ?? [])
      .filter((a) => !a.city || matchCity(a.city))
      .slice(0, 12);

    const cityName =
      recentSessions[0]?.city ??
      clubs[0]?.city ??
      clubs[0]?.region ??
      articles.find((a) => a.city)?.city ??
      wantedCitySlug.replace(/-/g, " ");

    const hasContent = recentSessions.length > 0 || clubs.length > 0 || articles.length > 0;
    // City-scoped articles = articles that actually name THIS city (city-less
    // national articles are excluded — they render everywhere and cannot make
    // one city hub unique).
    const cityScopedArticles = articles.filter((a) => a.city && matchCity(a.city));
    const indexable = isCityHubIndexable({
      sessions: recentSessions.length,
      // Directory-only stub listings remain browseable but are not unique
      // first-party city evidence. Use the public club + sitemap quality gate.
      clubs: clubs.filter((club) => isSubstantialClub(club)).length,
      cityScopedArticles: cityScopedArticles.length,
    });

    return {
      sport: { slug: sport.slug, name: sport.name },
      city: { name: cityName, slug: wantedCitySlug },
      cities: [],
      indexable,
      recentSessions,
      topClubs: clubs.slice(0, 8).map((c: any) => ({
        id: c.id,
        slug: c.slug,
        name: c.name,
        city: c.city ?? c.region ?? null,
        member_count: c.member_count ?? null,
      })),
      articles: articles.map((a: any) => ({
        slug: a.slug,
        title: a.title,
        excerpt: a.excerpt,
        published_at: a.published_at,
        hero_url: a.hero_url,
      })),
      hasContent,
    };
  });

/**
 * Lightweight presence probes for the sitemap-sports generator. Returns
 * the (sport, country, city?) tuples that have real content backing them.
 */
export const listSportHubCoverage = createServerFn({ method: "GET" }).handler(
  async (): Promise<
    Array<{ sport: string; city: string | null; cityName: string | null; lastmod: string }>
  > => {
    const [sessionsRes, clubsRes, articlesRes] = await Promise.all([
      supabaseAdmin
        .from("sessions")
        .select("city, updated_at, sport_id, sports!inner(name)")
        .eq("visibility", "public")
        .eq("status", "scheduled")
        .gte("start_at", new Date().toISOString())
        .limit(2000),
      supabaseAdmin
        .from("clubs")
        .select("city, region, updated_at, sport_id, member_count, description, listing_kind, verified, sports!inner(name)")
        .eq("is_public", true)
        .limit(2000),
      supabaseAdmin
        .from("articles")
        .select("sport_slug, city, updated_at")
        .eq("status", "published")
        .or(excludesNonIndexableSessionArticles)
        .limit(2000),
    ]);
    if (sessionsRes.error || clubsRes.error || articlesRes.error) {
      throw new Error(HUB_READ_ERROR);
    }
    const sessions = sessionsRes.data;
    const clubs = clubsRes.data;
    const articles = articlesRes.data;
    const map = new Map<
      string,
      { lastmod: string; cityName: string | null; sessions: number; clubs: number }
    >();
    const add = (
      sportSlug: string | null,
      city: string | null,
      updated_at: string,
      kind: "session" | "club" | "article",
    ) => {
      if (!sportSlug) return;
      const sport = getSport(sportSlug);
      if (!sport) return;
      const slug = city ? citySlug(city) : null;
      if (city && !isIndexableCitySlug(slug)) return;
      const key = `${sport.slug}|${slug ?? ""}`;
      const prev = map.get(key);
      const lm = updated_at?.slice(0, 10) ?? new Date().toISOString().slice(0, 10);
      const next = prev ?? { lastmod: lm, cityName: city, sessions: 0, clubs: 0 };
      if (kind === "session") next.sessions += 1;
      if (kind === "club") next.clubs += 1;
      if (!prev || lm > prev.lastmod) next.lastmod = lm;
      map.set(key, next);
    };
    for (const s of sessions ?? []) {
      const name = (s as any).sports?.name?.toLowerCase?.().replace(/\s+/g, "-");
      add(name, s.city, s.updated_at, "session");
      add(name, null, s.updated_at, "session");
    }
    // Reuse the city head quality rule; one-member seeded directory records
    // must never be evidence to promote an indexable sport/city sitemap URL.
    for (const c of (clubs ?? []).filter((club) => isSubstantialClub(club))) {
      const name = (c as any).sports?.name?.toLowerCase?.().replace(/\s+/g, "-");
      add(name, (c.city ?? c.region) as string | null, c.updated_at, "club");
      add(name, null, c.updated_at, "club");
    }
    for (const a of articles ?? []) {
      add(a.sport_slug, a.city, a.updated_at, "article");
      add(a.sport_slug, null, a.updated_at, "article");
    }
    // A city URL only survives when the city has inventory a reader can act on,
    // which is the same rule the city page uses for its robots tag
    // (isCityHubIndexable). Articles used to promote city URLs here, so five
    // "0 upcoming sessions, 0 clubs" pages stayed in this sitemap while their
    // pages told crawlers not to index them. Sport-only hubs are unaffected.
    return Array.from(map.entries())
      .filter(([key]) => {
        const citySlugVal = key.split("|")[1];
        if (!citySlugVal) return true;
        const v = map.get(key);
        return !!v && citySurvivesCoverageFilter({ sessions: v.sessions, clubs: v.clubs });
      })
      .map(([key, v]) => {
        const [sport, citySlugVal] = key.split("|");
        return { sport, city: citySlugVal || null, cityName: v.cityName, lastmod: v.lastmod };
      });
  },
);

