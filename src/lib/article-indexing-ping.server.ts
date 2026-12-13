/**
 * R149: Search Engine Instant Indexing (Google Indexing API + IndexNow)
 * with exponential backoff and strict https://ilwirsports.app URL validation.
 */

const ALLOWED_ORIGIN = "https://ilwirsports.app";
const BACKOFF_MS = [250, 750] as const;
/**
 * IndexNow looks for the key at <host>/<key>.txt by default; ours is served at a
 * fixed path instead, so every ping must declare it or verification 404s.
 */
export const INDEXNOW_KEY_LOCATION = `${ALLOWED_ORIGIN}/ilwir-indexnow-key.txt`;

export interface IndexingPingResult {
  provider: "google_indexing" | "indexnow";
  url: string;
  status: "sent" | "skipped_unconfigured" | "failed";
  httpStatus?: number;
  error?: string;
}

export function buildCanonicalArticleUrl(slug: string): string {
  const clean = slug.trim().replace(/^\/+/, "");
  if (!clean || !/^[a-z0-9][a-z0-9-/]*$/i.test(clean)) {
    throw new Error("invalid_article_slug");
  }
  return `${ALLOWED_ORIGIN}/blog/${clean}`;
}

async function fetchWithBackoff(
  input: string,
  init: RequestInit,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= BACKOFF_MS.length; attempt++) {
    try {
      const res = await fetchImpl(input, init);
      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) {
        return res;
      }
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastErr = err;
    }
    if (attempt < BACKOFF_MS.length) {
      await new Promise((r) => setTimeout(r, BACKOFF_MS[attempt]));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("indexing_request_failed");
}

export async function pingIndexNow(
  urls: string[],
  opts?: { key?: string; fetchImpl?: typeof fetch },
): Promise<IndexingPingResult> {
  const key = opts?.key ?? (typeof process !== "undefined" ? process.env.INDEXNOW_KEY?.trim() : "");
  const primary = urls[0] ?? ALLOWED_ORIGIN;
  if (!key) {
    return { provider: "indexnow", url: primary, status: "skipped_unconfigured" };
  }
  const safeUrls = urls.filter((u) => u.startsWith(`${ALLOWED_ORIGIN}/`));
  if (safeUrls.length === 0) {
    return { provider: "indexnow", url: primary, status: "failed", error: "no_allowlisted_urls" };
  }
  try {
    const res = await fetchWithBackoff(
      "https://api.indexnow.org/indexnow",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          host: "ilwirsports.app",
          key,
          keyLocation: INDEXNOW_KEY_LOCATION,
          urlList: safeUrls,
        }),
      },
      opts?.fetchImpl,
    );
    return {
      provider: "indexnow",
      url: safeUrls[0],
      status: res.ok ? "sent" : "failed",
      httpStatus: res.status,
    };
  } catch (err) {
    return {
      provider: "indexnow",
      url: safeUrls[0],
      status: "failed",
      error: err instanceof Error ? err.message : "unknown_error",
    };
  }
}

export async function pingGoogleIndexing(
  url: string,
  opts?: { accessToken?: string; fetchImpl?: typeof fetch },
): Promise<IndexingPingResult> {
  const token =
    opts?.accessToken ??
    (typeof process !== "undefined" ? process.env.GOOGLE_INDEXING_ACCESS_TOKEN?.trim() : "");
  if (!token) {
    return { provider: "google_indexing", url, status: "skipped_unconfigured" };
  }
  if (!url.startsWith(`${ALLOWED_ORIGIN}/`)) {
    return { provider: "google_indexing", url, status: "failed", error: "origin_not_allowlisted" };
  }
  try {
    const res = await fetchWithBackoff(
      "https://indexing.googleapis.com/v3/urlNotifications:publish",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ url, type: "URL_UPDATED" }),
      },
      opts?.fetchImpl,
    );
    return {
      provider: "google_indexing",
      url,
      status: res.ok ? "sent" : "failed",
      httpStatus: res.status,
    };
  } catch (err) {
    return {
      provider: "google_indexing",
      url,
      status: "failed",
      error: err instanceof Error ? err.message : "unknown_error",
    };
  }
}

export async function notifySearchEnginesOnArticlePublish(params: {
  slug: string;
  indexNowKey?: string;
  googleAccessToken?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ canonicalUrl: string; results: IndexingPingResult[] }> {
  const canonicalUrl = buildCanonicalArticleUrl(params.slug);
  const [googleRes, indexNowRes] = await Promise.all([
    pingGoogleIndexing(canonicalUrl, {
      accessToken: params.googleAccessToken,
      fetchImpl: params.fetchImpl,
    }),
    pingIndexNow([canonicalUrl], {
      key: params.indexNowKey,
      fetchImpl: params.fetchImpl,
    }),
  ]);
  return { canonicalUrl, results: [googleRes, indexNowRes] };
}
