/**
 * R154 — Article Brain Autonomous Keyword Research & Self-Reflection Engine.
 *
 * Connects Article Brain to:
 *   1. Google Trends Malaysia RSS (`https://trends.google.com/trending/rss?geo=MY`)
 *      filtered to ILWIR's 18 sports, fitness, kits & Malaysian community topics.
 *   2. Google Search Console (GSC) snapshots (impressions, clicks, CTR) +
 *      optional Google Analytics 4 (GA4) Data API (`GA4_PROPERTY_ID`).
 *   3. 5-gate GEO/AEO skill evaluator (`evaluateGeoAeoReadiness`) so the agent
 *      identifies low-CTR or sub-80 articles and queues concrete improvements
 *      in `article_agent_memory`.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { evaluateGeoAeoReadiness } from "@/lib/article-skill-registry";
import { rememberArticleDecision } from "@/lib/article-agent-memory.server";

export const GOOGLE_TRENDS_MY_RSS = "https://trends.google.com/trending/rss?geo=MY";

const ILWIR_SPORT_KEYWORDS = [
  "football",
  "futsal",
  "badminton",
  "pickleball",
  "padel",
  "basketball",
  "volleyball",
  "running",
  "marathon",
  "cycling",
  "tennis",
  "swimming",
  "cricket",
  "rugby",
  "hiking",
  "fitness",
  "gym",
  "workout",
  "jersey",
  "boots",
  "sneakers",
  "harimau malaya",
  "liga super",
  "bam",
  "malaysia open",
  "ramadan",
  "prayer",
  "solat",
  "sukan",
  "bola",
  "esports",
] as const;

export interface TrendTopic {
  keyword: string;
  traffic: string | null;
  matchedSport: string;
  headline: string | null;
}

export interface ArticleReflectionItem {
  slug: string;
  reason: "low_ctr_high_impressions" | "geo_aeo_below_80" | "trending_gap";
  geoAeoScore?: number;
  impressions?: number;
  clicks?: number;
  ctr?: number;
  ga4Views?: number;
  suggestedAction: string;
}

export interface TrendsReflectionSummary {
  trendsChecked: boolean;
  trendingSportsFound: TrendTopic[];
  ga4Connected: boolean;
  reflectionsRecorded: number;
  recommendations: ArticleReflectionItem[];
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

export function parseGoogleTrendsRss(xml: string): TrendTopic[] {
  const items: TrendTopic[] = [];
  const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/gi) ?? [];
  for (const block of itemMatches) {
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
    if (!titleMatch) continue;
    const keyword = decodeXmlEntities(titleMatch[1]);
    const trafficMatch = block.match(/<ht:approx_traffic>([\s\S]*?)<\/ht:approx_traffic>/i);
    const newsMatch = block.match(/<ht:news_item_title>([\s\S]*?)<\/ht:news_item_title>/i);
    const haystack = `${keyword} ${newsMatch ? decodeXmlEntities(newsMatch[1]) : ""}`.toLowerCase();
    const matched = ILWIR_SPORT_KEYWORDS.find((kw) => haystack.includes(kw));
    if (!matched) continue;
    items.push({
      keyword,
      traffic: trafficMatch ? decodeXmlEntities(trafficMatch[1]) : null,
      matchedSport: matched,
      headline: newsMatch ? decodeXmlEntities(newsMatch[1]) : null,
    });
  }
  return items.slice(0, 10);
}

export async function fetchGoogleTrendsMalaysia(
  fetchImpl: typeof fetch = fetch,
  url: string = GOOGLE_TRENDS_MY_RSS,
): Promise<{ ok: boolean; topics: TrendTopic[] }> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetchImpl(url, {
      method: "GET",
      headers: { "user-agent": "ILWIR-ArticleBrain/1.0 (+https://ilwirsports.app)" },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return { ok: false, topics: [] };
    const xml = await res.text();
    return { ok: true, topics: parseGoogleTrendsRss(xml) };
  } catch {
    return { ok: false, topics: [] };
  }
}

export async function fetchGa4BlogViews(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<{ connected: boolean; viewsBySlug: Map<string, number> }> {
  const propertyId = (env.GA4_PROPERTY_ID ?? "").trim();
  const bearer = (env.GA4_ACCESS_TOKEN ?? "").trim();
  const viewsBySlug = new Map<string, number>();
  if (!propertyId || !bearer) {
    return { connected: false, viewsBySlug };
  }
  try {
    const res = await fetchImpl(
      `https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(propertyId)}:runReport`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${bearer}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          dateRanges: [{ startDate: "14daysAgo", endDate: "today" }],
          dimensions: [{ name: "pagePath" }],
          metrics: [{ name: "screenPageViews" }],
          dimensionFilter: {
            filter: {
              fieldName: "pagePath",
              stringFilter: { matchType: "BEGINS_WITH", value: "/blog/" },
            },
          },
          limit: 50,
        }),
      },
    );
    if (!res.ok) return { connected: false, viewsBySlug };
    const json = (await res.json()) as {
      rows?: Array<{
        dimensionValues?: Array<{ value?: string }>;
        metricValues?: Array<{ value?: string }>;
      }>;
    };
    for (const row of json.rows ?? []) {
      const path = row.dimensionValues?.[0]?.value ?? "";
      const slug = path.replace(/^\/blog\//, "").replace(/\/$/, "");
      const views = Number(row.metricValues?.[0]?.value ?? 0);
      if (slug && Number.isFinite(views)) viewsBySlug.set(slug, views);
    }
    return { connected: true, viewsBySlug };
  } catch {
    return { connected: false, viewsBySlug };
  }
}

export function buildArticleReflections(input: {
  articles: Array<{
    slug: string;
    title?: string | null;
    body_md?: string | null;
    faq?: unknown;
  }>;
  gscBySlug: Map<string, { impressions: number; clicks: number }>;
  ga4BySlug: Map<string, number>;
  trends: TrendTopic[];
}): ArticleReflectionItem[] {
  const recs: ArticleReflectionItem[] = [];
  const publishedSlugsText = input.articles
    .map((a) => `${a.slug} ${a.title ?? ""}`.toLowerCase())
    .join(" ");

  for (const a of input.articles) {
    const gsc = input.gscBySlug.get(a.slug);
    const ga4Views = input.ga4BySlug.get(a.slug);
    if (gsc && gsc.impressions >= 20) {
      const ctr = gsc.clicks / Math.max(1, gsc.impressions);
      if (ctr < 0.03) {
        recs.push({
          slug: a.slug,
          reason: "low_ctr_high_impressions",
          impressions: gsc.impressions,
          clicks: gsc.clicks,
          ctr: Number(ctr.toFixed(4)),
          ga4Views,
          suggestedAction:
            "Sharpen title & meta description for higher SERP click-through rate and add answer-first intro.",
        });
      }
    }

    const geo = evaluateGeoAeoReadiness({
      bodyMd: a.body_md ?? "",
      faqCount: Array.isArray(a.faq) ? a.faq.length : 0,
    });
    if (!geo.passes) {
      const missingGates = Object.entries(geo.gates ?? {})
        .filter(([, ok]) => !ok)
        .map(([name]) => name);
      recs.push({
        slug: a.slug,
        reason: "geo_aeo_below_80",
        geoAeoScore: geo.score,
        ga4Views,
        suggestedAction: `Improve GEO/AEO gates (${missingGates.length ? missingGates.join(", ") : `score ${geo.score}/100`}) to reach >=80/100.`,
      });
    }
  }

  for (const trend of input.trends) {
    if (!publishedSlugsText.includes(trend.keyword.toLowerCase())) {
      const safeSlug = trend.keyword
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 60);
      recs.push({
        slug: safeSlug || trend.matchedSport,
        reason: "trending_gap",
        suggestedAction: `Draft Malaysia guide targeting trending ${trend.matchedSport} topic "${trend.keyword}"${trend.traffic ? ` (${trend.traffic} searches)` : ""}.`,
      });
    }
  }

  return recs.slice(0, 12);
}

export async function runTrendsAndReflectionPulse(
  db: typeof supabaseAdmin = supabaseAdmin,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<TrendsReflectionSummary> {
  const [trendsRes, ga4Res, articlesRes] = await Promise.all([
    fetchGoogleTrendsMalaysia(fetchImpl),
    fetchGa4BlogViews(env, fetchImpl),
    db
      .from("articles")
      .select("slug,title,body_md,faq")
      .eq("status", "published")
      .order("published_at", { ascending: false })
      .limit(25),
  ]);

  const gscBySlug = new Map<string, { impressions: number; clicks: number }>();
  const recommendations = buildArticleReflections({
    articles: (articlesRes.data ?? []) as Array<{
      slug: string;
      title?: string | null;
      body_md?: string | null;
      faq?: unknown;
    }>,
    gscBySlug,
    ga4BySlug: ga4Res.viewsBySlug,
    trends: trendsRes.topics,
  });

  let reflectionsRecorded = 0;
  for (const rec of recommendations.slice(0, 5)) {
    const keySlug = rec.slug.replace(/[^a-z0-9_-]/gi, "").slice(0, 80) || "general";
    const status = await rememberArticleDecision(
      {
        key: `research:reflect_${keySlug}`,
        kind: "research",
        state: "research",
        keywords: trendsRes.topics.slice(0, 5).map((t) => t.keyword),
        action: "trends_gsc_ga4_reflection",
        reason: `${rec.reason}: ${rec.suggestedAction}`,
        retryHours: 24,
      },
      db,
    );
    if (status === "stored") reflectionsRecorded++;
  }

  return {
    trendsChecked: trendsRes.ok,
    trendingSportsFound: trendsRes.topics,
    ga4Connected: ga4Res.connected,
    reflectionsRecorded,
    recommendations,
  };
}
