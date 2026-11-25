/**
 * Google Search Console connector signal for ILWIR Article Autopilot.
 *
 * This is Search Analytics + sitemap SUBMISSION, not Google Indexing API.
 * GSC discovery, crawling and index inclusion are controlled by Google.
 * An editor-only connected integration is not sufficient: runtime keys must
 * exist. All errors are explicit "unavailable", never fabricated zero traffic.
 */
const GATEWAY = "https://connector-gateway.lovable.dev/google_search_console";
const SITE = "https://ilwirsports.app/";
const SITEMAP = "https://ilwirsports.app/sitemap.xml";

export type KeywordSignal = {
  query: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
};
export type SearchSignals =
  | { state: "available"; start: string; end: string; keywords: KeywordSignal[] }
  | { state: "unavailable"; reason: string; keywords: [] };

function connectorHeaders(env: Record<string, string | undefined>): Record<string, string> | null {
  if (!env.LOVABLE_API_KEY || !env.GOOGLE_SEARCH_CONSOLE_API_KEY) return null;
  return {
    Authorization: `Bearer ${env.LOVABLE_API_KEY}`,
    "X-Connection-Api-Key": env.GOOGLE_SEARCH_CONSOLE_API_KEY,
    "Content-Type": "application/json",
  };
}

function ymdUtcDaysAgo(days: number) {
  const date = new Date(Date.now() - days * 86_400_000);
  return date.toISOString().slice(0, 10);
}

export async function readSearchSignals(
  env: Record<string, string | undefined>,
  request: typeof fetch = fetch,
): Promise<SearchSignals> {
  const headers = connectorHeaders(env);
  if (!headers)
    return { state: "unavailable", reason: "connector_credentials_missing", keywords: [] };
  const start = ymdUtcDaysAgo(31);
  const end = ymdUtcDaysAgo(3); // avoid treating unfinalized recent days as zero demand
  try {
    const res = await request(
      `${GATEWAY}/webmasters/v3/sites/${encodeURIComponent(SITE)}/searchAnalytics/query`,
      {
        method: "POST",
        headers,
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          startDate: start,
          endDate: end,
          dimensions: ["query"],
          rowLimit: 100,
          type: "web",
        }),
      },
    );
    if (!res.ok)
      return { state: "unavailable", reason: `connector_http_${res.status}`, keywords: [] };
    const data: unknown = await res.json();
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return { state: "unavailable", reason: "invalid_connector_payload", keywords: [] };
    }
    // Search Console legitimately omits "rows" when there are no query
    // impressions. A successful empty result is not a connector outage.
    const rawRows = (data as Record<string, unknown>).rows;
    if (rawRows !== undefined && !Array.isArray(rawRows)) {
      return { state: "unavailable", reason: "invalid_connector_payload", keywords: [] };
    }
    const keywords: KeywordSignal[] = (rawRows ?? ([] as Array<Record<string, unknown>>)).flatMap(
      (row) => {
        const query = Array.isArray(row.keys) ? String(row.keys[0] ?? "").trim() : "";
        const clicks = Number(row.clicks);
        const impressions = Number(row.impressions);
        const ctr = Number(row.ctr);
        const position = Number(row.position);
        if (
          !query ||
          query.length > 180 ||
          [clicks, impressions, ctr, position].some((n) => !Number.isFinite(n))
        )
          return [];
        return [{ query, clicks, impressions, ctr, position }];
      },
    );
    keywords.sort((a, b) => b.impressions - a.impressions);
    return { state: "available", start, end, keywords };
  } catch {
    return { state: "unavailable", reason: "connector_timeout_or_network", keywords: [] };
  }
}

export function priorityForProduct(title: string, signals: SearchSignals): number {
  if (signals.state !== "available") return 0;
  const words = new Set(
    title
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((s) => s.length >= 4),
  );
  return signals.keywords.reduce((score, row) => {
    const matches = row.query
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => words.has(w)).length;
    return score + (matches ? Math.min(row.impressions, 2000) * (1 - row.ctr) * matches : 0);
  }, 0);
}

export async function submitArticleSitemap(
  env: Record<string, string | undefined>,
  request: typeof fetch = fetch,
): Promise<"submitted" | "unavailable" | "failed"> {
  const headers = connectorHeaders(env);
  if (!headers) return "unavailable";
  try {
    const url = `${GATEWAY}/webmasters/v3/sites/${encodeURIComponent(SITE)}/sitemaps/${encodeURIComponent(SITEMAP)}`;
    const response = await request(url, {
      method: "PUT",
      headers,
      signal: AbortSignal.timeout(8000),
    });
    return response.ok ? "submitted" : "failed";
  } catch {
    return "failed";
  }
}

export type ArticlePageSignals =
  | {
      state: "available";
      start: string;
      end: string;
      coverage: "top_rows_only";
      pages: Array<{ url: string; clicks: number; impressions: number; position: number }>;
    }
  | { state: "unavailable"; reason: string; pages: [] };

/** Comparable 28-day finalized periods. GSC dates are PT, not MYT. */
export async function readArticlePageSignals(
  env: Record<string, string | undefined>,
  prior: 0 | 1,
  request: typeof fetch = fetch,
): Promise<ArticlePageSignals> {
  const headers = connectorHeaders(env);
  if (!headers) return { state: "unavailable", reason: "connector_credentials_missing", pages: [] };
  const end = ymdUtcDaysAgo(3 + prior * 28),
    start = ymdUtcDaysAgo(30 + prior * 28);
  try {
    const res = await request(
      `${GATEWAY}/webmasters/v3/sites/${encodeURIComponent(SITE)}/searchAnalytics/query`,
      {
        method: "POST",
        headers,
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          startDate: start,
          endDate: end,
          dimensions: ["page"],
          rowLimit: 1000,
          type: "web",
          dataState: "final",
        }),
      },
    );
    if (!res.ok) throw new Error("connector_http_error");
    const data = (await res.json()) as {
      rows?: Array<{
        keys?: unknown[];
        clicks?: unknown;
        impressions?: unknown;
        position?: unknown;
      }>;
    };
    if (
      !data ||
      typeof data !== "object" ||
      Array.isArray(data) ||
      (data.rows !== undefined && !Array.isArray(data.rows)) ||
      (data.rows?.length ?? 0) > 1000
    )
      throw new Error("connector_payload_invalid");
    const pages = (data.rows ?? [])
      .map((row) => {
        const url = row.keys?.[0],
          clicks = row.clicks,
          impressions = row.impressions,
          position = row.position;
        if (typeof url !== "string" || !/^https:\/\/ilwirsports\.app\/blog\/[a-z0-9-]+$/.test(url))
          return null;
        if (
          typeof clicks !== "number" ||
          typeof impressions !== "number" ||
          typeof position !== "number" ||
          ![clicks, impressions, position].every((v) => Number.isFinite(v) && v >= 0)
        )
          throw new Error("connector_metric_invalid");
        return { url, clicks, impressions, position };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);
    return { state: "available", start, end, coverage: "top_rows_only", pages };
  } catch {
    return { state: "unavailable", reason: "connector_unavailable_or_invalid", pages: [] };
  }
}
