/**
 * Public discovery rails — feeds the DiscoveryRails component mounted on
 * every public hub / detail page (sports, country, city, club, session,
 * article, author). Pulls real data from the DB and falls back to the
 * SPORTS / COUNTRIES taxonomy so rails are NEVER empty on a fresh DB.
 *
 * Unauthenticated. Safe for SSR + crawler indexing.
 */
import { keepServedLink } from "@/lib/served-sport-city";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { realAccountUserIds, nonRealMemberCountByClub } from "@/lib/account-kind-scope.server";
import { excludesNonIndexableSessionArticles } from "@/lib/session-article/visibility";
import { selectTrendingClubs } from "@/lib/discovery-rails-select";
import {
  SPORTS,
  COUNTRIES,
  getSport,
  getCountry,
  citySlug,
  sportCityPath,
} from "@/lib/seo-taxonomy";

export interface RailLink {
  href: string;
  label: string;
  meta?: string;
}

export interface DiscoveryRailsPayload {
  trendingSports: RailLink[];
  popularCountries: RailLink[];
  popularCities: RailLink[];
  trendingClubs: RailLink[];
  upcomingSessions: RailLink[];
  recentArticles: RailLink[];
  relatedSports: RailLink[];
  recentlyPublished: RailLink[];
  aroundTheWorld: RailLink[];
}

const Input = z.object({
  sport: z.string().optional(),
  country: z.string().optional(),
  city: z.string().optional(),
  excludeClubId: z.string().optional(),
  excludeSessionId: z.string().optional(),
  excludeArticleSlug: z.string().optional(),
});

/**
 * Weighted popularity score: 70% activity, 30% recency.
 * activityNorm = activity / maxActivity (clamped to 1)
 * recencyNorm = clamp(1 - daysSince(lastActivityAt)/30, 0, 1)
 * Exported for tests + reuse.
 */
export function scoreWeighted(
  activity: number,
  maxActivity: number,
  lastActivityAt: string | Date | null | undefined,
  now: Date = new Date(),
): number {
  const a = maxActivity > 0 ? Math.min(1, activity / maxActivity) : 0;
  let r = 0;
  if (lastActivityAt) {
    const t = lastActivityAt instanceof Date ? lastActivityAt : new Date(lastActivityAt);
    if (!isNaN(t.getTime())) {
      const days = (now.getTime() - t.getTime()) / 86400000;
      r = Math.max(0, Math.min(1, 1 - days / 30));
    }
  }
  return 0.7 * a + 0.3 * r;
}

// In-memory TTL cache. Discovery rails are public, identical for every
// anonymous visitor with the same context, and recompute is dominated by
// 6+ DB roundtrips. A short server-side cache cuts cold loader latency
// without affecting freshness for crawlers (rails update on the next tick).
const RAILS_CACHE_TTL_MS = 60_000;
const RAILS_DB_TIMEOUT_MS = 2_500;
const railsCache = new Map<string, { at: number; payload: DiscoveryRailsPayload }>();

/**
 * One live sport-city hub per country, newest article first. /sports/{sport}/{city} only
 * answers 200 when that sport has content in that city (getSportCityHub: sessions, clubs or
 * articles), so every link is backed by a published article carrying that sport + city.
 * Pure and exported so the content-availability contract is testable without the DB.
 */
export function aroundTheWorldFromArticles(
  articles: ReadonlyArray<{
    sport_slug: string | null;
    country_code: string | null;
    city: string | null;
    published_at: string | null;
  }>,
  currentCountryCode: string | null | undefined,
): RailLink[] {
  const byCountry = new Map<string, RailLink & { at: string }>();
  for (const a of articles) {
    if (!a.sport_slug || !a.city || !a.country_code) continue;
    if (a.country_code === currentCountryCode) continue;
    const sport = getSport(a.sport_slug);
    const slug = citySlug(a.city);
    if (!sport || !slug) continue;
    const at = a.published_at ?? "";
    const prev = byCountry.get(a.country_code);
    if (prev && prev.at >= at) continue;
    byCountry.set(a.country_code, {
      href: `/sports/${sport.slug}/${slug}`,
      label: `${sport.name} in ${a.city}`,
      at,
    });
  }
  return [...byCountry.values()]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 8)
    .map(({ at: _at, ...link }) => link);
}

/**
 * Minimal taxonomy-only payload. Served instantly when the DB is slow or
 * unreachable so /discover and hub pages never hang on a cold loader.
 * Exported so the resilience contract can be tested without a Start runtime.
 */
export function buildFallbackPayload(ctx: z.infer<typeof Input>): DiscoveryRailsPayload {
  const currentSport = ctx.sport ? getSport(ctx.sport) : null;
  const currentCountry = ctx.country ? getCountry(ctx.country) : null;
  const trendingSports: RailLink[] = SPORTS.filter((s) => s.slug !== currentSport?.slug)
    .slice(0, 8)
    .map((s) => ({ href: `/discover?sport=${s.slug}`, label: s.name }));
  // /country/{code} only answers 200 when the country has real content (getCountryHub).
  // A static fallback cannot prove that, so it links no country rather than a dead one.
  const popularCountries: RailLink[] = [];
  const sportSlug = currentSport?.slug ?? "football";
  const popularCities: RailLink[] = COUNTRIES.flatMap((c) =>
    c.primaryCities.slice(0, 2).map((city) => {
      const href = sportCityPath(sportSlug, city, c.code) ?? `/sports/${sportSlug}`;
      return { href, label: city };
    }),
  )
    .filter((l) => keepServedLink(l, SPORTS.map((s) => s.slug)))
    .slice(0, 10);
  const relatedSports: RailLink[] = currentSport
    ? SPORTS.filter((s) => s.category === currentSport.category && s.slug !== currentSport.slug)
        .slice(0, 6)
        .map((s) => ({ href: `/discover?sport=${s.slug}`, label: s.name }))
    : [];
  // /sports/{sport}/{country-code} is not a route at all (only /sports/{sport}/{city}
  // exists), and the served city hubs are content-gated. No blind links from the fallback.
  const aroundTheWorld: RailLink[] = [];
  return {
    trendingSports,
    popularCountries,
    popularCities,
    trendingClubs: [],
    upcomingSessions: [],
    recentArticles: [],
    relatedSports,
    recentlyPublished: [],
    aroundTheWorld,
  };
}

async function servedSportHubSlugs(): Promise<Set<string> | null> {
  const [sessionsRes, clubsRes, articlesRes] = await Promise.all([
    supabaseAdmin.from("sessions").select("sports!inner(slug)")
      .eq("visibility", "public").eq("status", "scheduled")
      .gte("start_at", new Date().toISOString()).limit(500),
    supabaseAdmin.from("clubs").select("sports!inner(slug)")
      .eq("is_public", true).limit(500),
    supabaseAdmin.from("articles").select("sport_slug")
      .eq("status", "published").limit(500),
  ]);
  if (sessionsRes.error || clubsRes.error || articlesRes.error) return null;
  const set = new Set<string>();
  const take = (v: any) => {
    const slug = Array.isArray(v) ? v[0]?.slug : v?.slug;
    if (slug) set.add(slug);
  };
  for (const row of (sessionsRes.data ?? []) as any[]) take(row.sports);
  for (const row of (clubsRes.data ?? []) as any[]) take(row.sports);
  for (const row of (articlesRes.data ?? []) as any[]) if (row.sport_slug) set.add(row.sport_slug);
  return set;
}

export const getDiscoveryRails = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => Input.parse(d ?? {}))
  .handler(async ({ data }): Promise<DiscoveryRailsPayload> => {
    const cacheKey = JSON.stringify(data);
    const hit = railsCache.get(cacheKey);
    if (hit && Date.now() - hit.at < RAILS_CACHE_TTL_MS) return hit.payload;
    const ctx = data;
    const currentSport = ctx.sport ? getSport(ctx.sport) : null;
    const currentCountry = ctx.country ? getCountry(ctx.country) : null;

    let clubsRes: any, sessionsRes: any, articlesRes: any, recentArticlesRes: any;
    try {
      // The promise array is built INSIDE the try on purpose: supabaseAdmin is
      // a lazy Proxy that throws on first access when the service-role env is
      // unavailable. Constructing it outside would bypass the documented
      // "rails are NEVER empty on a fresh DB" fallback and 500 the page.
      const settled = await Promise.race([
        Promise.all([
          supabaseAdmin
            .from("clubs")
            .select("id, slug, name, city, member_count")
            .eq("is_public", true)
            .order("member_count", { ascending: false, nullsFirst: false })
            .limit(12),
          supabaseAdmin
            .from("sessions")
            .select("id, slug, title, start_at, city, venue_name, host_id")
            .eq("visibility", "public")
            .eq("status", "scheduled")
            .gte("start_at", new Date().toISOString())
            .order("start_at", { ascending: true })
            .limit(12),
          supabaseAdmin
            .from("articles")
            .select("slug, title, sport_slug, country_code, city, published_at")
            .eq("status", "published")
            .or(excludesNonIndexableSessionArticles)
            .order("published_at", { ascending: false, nullsFirst: false })
            .limit(40),
          supabaseAdmin
            .from("articles")
            .select("slug, title, published_at")
            .eq("status", "published")
            .or(excludesNonIndexableSessionArticles)
            .order("published_at", { ascending: false, nullsFirst: false })
            .limit(8),
        ]),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("rails-db-timeout")), RAILS_DB_TIMEOUT_MS),
        ),
      ]);
      [clubsRes, sessionsRes, articlesRes, recentArticlesRes] = settled as any;
    } catch (err) {
      console.warn(
        "[discovery-rails] DB slow/unavailable — serving fallback",
        (err as Error).message,
      );
      const fallback = buildFallbackPayload(ctx);
      // Cache the fallback for a short window so we don't re-time-out every hit.
      railsCache.set(cacheKey, { at: Date.now(), payload: fallback });
      return fallback;
    }

    const servedHubs = await servedSportHubSlugs();

    const clubs = (clubsRes.data ?? []).filter((c: any) => c.id !== ctx.excludeClubId);

    // Account-kind read-path filter (owner request, 18 Dec). Only sessions
    // hosted by a real account appear, and clubs.member_count is a stored
    // counter that includes non-real members, so the number rendered here is
    // corrected on the read path. A failed classification read returns null and
    // leaves both untouched. No session, club or membership row is modified.
    const realIds = await realAccountUserIds();
    const nonRealByClub = realIds
      ? await nonRealMemberCountByClub(
          clubs.map((c: any) => c.id),
          realIds,
        )
      : new Map<string, number>();
    for (const c of clubs) {
      const excluded = nonRealByClub.get(c.id) ?? 0;
      if (excluded > 0 && c.member_count != null) {
        c.member_count = Math.max(0, Number(c.member_count) - excluded);
      }
    }

    const sessions = (sessionsRes.data ?? [])
      .filter((s: any) => s.id !== ctx.excludeSessionId)
      .filter((s: any) => (realIds ? !!s.host_id && realIds.has(s.host_id) : true));
    const articles = (articlesRes.data ?? []).filter((a: any) => a.slug !== ctx.excludeArticleSlug);

    // Weighted popularity: 70% activity, 30% recency (30-day window).
    const sportCounts = new Map<string, number>();
    const sportLatest = new Map<string, string>();
    for (const a of articles) {
      if (a.sport_slug) {
        sportCounts.set(a.sport_slug, (sportCounts.get(a.sport_slug) ?? 0) + 1);
        if (a.published_at) {
          const prev = sportLatest.get(a.sport_slug);
          if (!prev || a.published_at > prev) sportLatest.set(a.sport_slug, a.published_at);
        }
      }
    }
    const maxSport = Math.max(1, ...sportCounts.values());
    const trendingSports: RailLink[] = SPORTS.slice()
      .filter((s) => s.slug !== currentSport?.slug)
      .map((s) => ({
        s,
        score: scoreWeighted(
          sportCounts.get(s.slug) ?? 0,
          maxSport,
          sportLatest.get(s.slug) ?? null,
        ),
      }))
      .filter(({ s }) => !servedHubs || servedHubs.has(s.slug))
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map(({ s }) => ({
        href: `/sports/${s.slug}`,
        label: s.name,
        meta: sportCounts.get(s.slug) ? `${sportCounts.get(s.slug)} articles` : undefined,
      }));

    // Related sports — same category as current sport.
    const relatedSports: RailLink[] = currentSport
      ? SPORTS.filter((s) => s.category === currentSport.category && s.slug !== currentSport.slug)
          .filter((s) => !servedHubs || servedHubs.has(s.slug))
          .slice(0, 6)
          .map((s) => ({ href: `/sports/${s.slug}`, label: s.name }))
      : [];

    // Popular countries — weighted by article count + recency.
    const countryCounts = new Map<string, number>();
    const countryLatest = new Map<string, string>();
    for (const a of articles) {
      if (a.country_code) {
        countryCounts.set(a.country_code, (countryCounts.get(a.country_code) ?? 0) + 1);
        if (a.published_at) {
          const prev = countryLatest.get(a.country_code);
          if (!prev || a.published_at > prev) countryLatest.set(a.country_code, a.published_at);
        }
      }
    }
    const maxCountry = Math.max(1, ...countryCounts.values());
    // /country/{code} answers 404 until the country has real content (getCountryHub).
    // An article carrying the country code is exactly that content, so only countries
    // with at least one counted article are linked.
    const popularCountries: RailLink[] = COUNTRIES.slice()
      .filter((c) => c.code !== currentCountry?.code)
      .filter((c) => (countryCounts.get(c.code) ?? 0) > 0)
      .map((c) => ({
        c,
        score: scoreWeighted(
          countryCounts.get(c.code) ?? 0,
          maxCountry,
          countryLatest.get(c.code) ?? null,
        ),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map(({ c }) => ({ href: `/country/${c.code}`, label: c.name }));

    // Popular cities — weighted by combined activity + recency.
    const cityCounts = new Map<
      string,
      { name: string; sport?: string; country?: string; count: number; latest: string | null }
    >();
    const bump = (name: string, sport?: string, country?: string, latest?: string | null) => {
      const slug = citySlug(name);
      if (!slug) return;
      const prev = cityCounts.get(slug);
      const newLatest =
        latest && (!prev?.latest || latest > prev.latest) ? latest : (prev?.latest ?? null);
      cityCounts.set(slug, {
        name,
        sport: prev?.sport ?? sport,
        country: prev?.country ?? country,
        count: (prev?.count ?? 0) + 1,
        latest: newLatest,
      });
    };
    for (const a of articles) {
      if (a.city)
        bump(a.city, a.sport_slug ?? undefined, a.country_code ?? undefined, a.published_at);
    }
    for (const c of clubs) if (c.city) bump(c.city);
    for (const s of sessions) if (s.city) bump(s.city, undefined, undefined, s.start_at);
    if (cityCounts.size < 6) {
      for (const c of COUNTRIES) {
        for (const city of c.primaryCities) {
          bump(city, currentSport?.slug, c.code);
        }
      }
    }
    const maxCity = Math.max(1, ...Array.from(cityCounts.values(), (c) => c.count));
    const popularCities: RailLink[] = Array.from(cityCounts.values())
      .map((c) => ({ c, score: scoreWeighted(c.count, maxCity, c.latest) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 10)
      .map(({ c }): RailLink | null => {
        const sportForLink = currentSport?.slug ?? c.sport ?? "football";
        const countryForLink = c.country ?? currentCountry?.code ?? "my";
        // No fallback to /sports/<slug>: when sportCityPath cannot resolve the
        // pair it is because the sport is unknown (an article row with
        // sport_slug "guide" produced /sports/guide on /discover), and that
        // fallback is a guaranteed 404. Drop the entry instead.
        const href = sportCityPath(sportForLink, c.name, countryForLink);
        if (!href) return null;
        return { href, label: c.name };
      })
      .filter((l): l is RailLink => l !== null)
      .filter((l) => keepServedLink(l, SPORTS.map((s) => s.slug)));

    const trendingClubs: RailLink[] = selectTrendingClubs(clubs, 6).map((c: any) => ({
      href: `/club/${c.slug}`,
      label: c.name,
      meta: [c.city, c.member_count ? `${c.member_count} members` : null]
        .filter(Boolean)
        .join(" · "),
    }));

    const upcomingSessions: RailLink[] = sessions.slice(0, 6).map((s: any) => ({
      href: s.slug ? `/session/${s.slug}` : `/sessions/${s.id}`,
      label: s.title,
      meta: [
        new Date(s.start_at).toLocaleDateString(undefined, {
          weekday: "short",
          month: "short",
          day: "numeric",
        }),
        s.venue_name ?? s.city ?? undefined,
      ]
        .filter(Boolean)
        .join(" · "),
    }));

    // Related articles — bias toward same sport/country, else recent.
    const scoredArticles = articles
      .map((a: any) => {
        let score = 0;
        if (currentSport && a.sport_slug === currentSport.slug) score += 3;
        if (currentCountry && a.country_code === currentCountry.code) score += 2;
        if (ctx.city && a.city && citySlug(a.city) === citySlug(ctx.city)) score += 2;
        return { a, score };
      })
      .sort((x: { score: number }, y: { score: number }) => y.score - x.score)
      .slice(0, 6);
    const recentArticles: RailLink[] = scoredArticles.map(({ a }: { a: any }) => ({
      href: `/blog/${a.slug}`,
      label: a.title,
      meta: [a.sport_slug, a.city].filter(Boolean).join(" · ") || undefined,
    }));

    const recentlyPublished: RailLink[] = (recentArticlesRes.data ?? [])
      .filter((a: any) => a.slug !== ctx.excludeArticleSlug)
      .slice(0, 6)
      .map((a: any) => ({
        href: `/blog/${a.slug}`,
        label: a.title,
        meta: a.published_at
          ? new Date(a.published_at).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
              year: "numeric",
            })
          : undefined,
      }));

    // Around the world — one live sport-city hub per country. /sports/{sport}/{country-code}
    // is not a route (it always 404'd); the served shape is /sports/{sport}/{city}, gated on
    // that sport having content in that city, so each link is backed by a real article.
    const aroundTheWorld: RailLink[] = aroundTheWorldFromArticles(articles, currentCountry?.code);

    const payload: DiscoveryRailsPayload = {
      trendingSports,
      popularCountries,
      popularCities,
      trendingClubs,
      upcomingSessions,
      recentArticles,
      relatedSports,
      recentlyPublished,
      aroundTheWorld,
    };
    railsCache.set(cacheKey, { at: Date.now(), payload });
    // Bound memory: cap cache size; evict oldest entries when over.
    if (railsCache.size > 200) {
      const oldest = [...railsCache.entries()].sort((a, b) => a[1].at - b[1].at)[0]?.[0];
      if (oldest) railsCache.delete(oldest);
    }
    return payload;
  });
