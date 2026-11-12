/**
 * Bounded, read-only Search Console URL-monitor policy.
 * Google controls index inclusion; these are observations, never requests
 * through the restricted Indexing API or a way to override noindex.
 */
export const INDEX_MONITOR_ORIGIN = "https://ilwirsports.app";
export const INDEX_MONITOR_DAILY_LIMIT = 8;

export type IndexObservation = {
  url: string;
  verdict: "PASS" | "NEUTRAL" | "FAIL" | "UNKNOWN";
  coverage_state: string | null;
  robots_txt_state: string | null;
  google_canonical: string | null;
  user_canonical: string | null;
  last_crawl_time: string | null;
  inspected_at: string;
  source: "gsc_url_inspection";
};

const cleanString = (x: unknown, limit: number) =>
  typeof x === "string" ? x.trim().slice(0, limit) || null : null;

export function canonicalBlogSitemapUrls(xmls: string[]): string[] {
  const found = new Set<string>();
  for (const xml of xmls) {
    if (xml.length > 2_000_000 || !/<urlset\b/.test(xml)) continue;
    for (const match of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      try {
        const parsed = new URL(match[1].replaceAll("&amp;", "&"));
        if (parsed.origin !== INDEX_MONITOR_ORIGIN || parsed.search || parsed.hash) continue;
        if (!/^\/blog(?:\/[a-z0-9][a-z0-9-]*)?\/?$/.test(parsed.pathname)) continue;
        if (parsed.pathname.length > 240) continue;
        found.add(parsed.origin + parsed.pathname.replace(/\/$/, "") || INDEX_MONITOR_ORIGIN);
      } catch { /* Ignore malformed loc entries; never inspect third-party URLs. */ }
    }
  }
  return [...found].sort();
}

/** Deterministic rotating batches cover the whole eligible sitemap without
 * hammering the same eight URLs each day. */
export function dailyInspectionBatch(
  urls: string[], day: string, limit = INDEX_MONITOR_DAILY_LIMIT,
): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !urls.length || limit < 1) return [];
  const ordinal = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  if (!Number.isFinite(ordinal)) return [];
  const start = (ordinal * limit) % urls.length;
  const selected: string[] = [];
  for (let offset = 0; offset < Math.min(limit, urls.length); offset++) {
    selected.push(urls[(start + offset) % urls.length]);
  }
  return selected;
}

export type PreviousIndexInspection = {
  url: string;
  inspected_at: string | null;
  verdict: string | null;
};

/**
 * Give recently published, not-yet-observed public articles a fair share of
 * the eight daily inspections, while reserving at least half for the broader
 * sitemap. Never select off-sitemap URLs or retry recent observations.
 * A Google PASS is rechecked after 30 days; non-PASS observations after 7.
 */
export function prioritizedInspectionBatch(
  eligibleUrls: string[],
  articleUrls: string[],
  previous: PreviousIndexInspection[],
  day: string,
  limit = INDEX_MONITOR_DAILY_LIMIT,
): string[] {
  const canonical = [...new Set(eligibleUrls)].sort();
  if (!dailyInspectionBatch(canonical, day, Math.min(limit, canonical.length)).length) return [];
  const dayMs = Date.parse(`${day}T00:00:00Z`);
  const ordinal = Math.floor(dayMs / 86_400_000);
  const eligibleSet = new Set(canonical);
  const recent = new Map<string, PreviousIndexInspection>();
  for (const row of previous) {
    if (!eligibleSet.has(row.url)) continue;
    const earlier = recent.get(row.url);
    if (!earlier || Date.parse(row.inspected_at ?? "") > Date.parse(earlier.inspected_at ?? "")) {
      recent.set(row.url, row);
    }
  }
  const due = (url: string): boolean => {
    const row = recent.get(url);
    if (!row) return true;
    const at = Date.parse(row.inspected_at ?? "");
    if (!Number.isFinite(at)) return true;
    const cooldownDays = row.verdict === "PASS" ? 30 : 7;
    return dayMs - at >= cooldownDays * 86_400_000;
  };
  const batch: string[] = [];
  const seen = new Set<string>();
  const add = (url: string) => {
    if (batch.length >= limit || seen.has(url) || !due(url)) return;
    batch.push(url);
    seen.add(url);
  };
  const publicArticles = [...new Set(articleUrls)]
    .filter((url) => eligibleSet.has(url) && due(url))
    .sort((a, b) => Number(recent.has(a)) - Number(recent.has(b)) || a.localeCompare(b));
  for (const url of publicArticles) {
    if (batch.length >= Math.ceil(limit / 2)) break;
    add(url);
  }
  // Deterministic rotation prevents starvation of non-article site sections.
  const start = (ordinal * limit) % canonical.length;
  for (let i = 0; i < canonical.length && batch.length < limit; i++) {
    add(canonical[(start + i) % canonical.length]);
  }
  return batch;
}

export function normalizeIndexInspection(
  url: string, body: unknown, inspectedAt: string,
): IndexObservation | null {
  if (!body || typeof body !== "object" || !("inspectionResult" in body)) return null;
  const result = (body as { inspectionResult?: Record<string, unknown> }).inspectionResult;
  if (!result || typeof result !== "object") return null;
  const status = result.indexStatusResult;
  if (!status || typeof status !== "object") return null;
  const obj = status as Record<string, unknown>;
  const rawVerdict = obj.verdict;
  const verdict: IndexObservation["verdict"] = rawVerdict === "PASS" ||
    rawVerdict === "NEUTRAL" || rawVerdict === "FAIL" ? rawVerdict : "UNKNOWN";
  const stamp = cleanString(obj.lastCrawlTime, 50);
  return {
    url,
    verdict,
    coverage_state: cleanString(obj.coverageState, 240),
    robots_txt_state: cleanString(obj.robotsTxtState, 160),
    google_canonical: cleanString(obj.googleCanonical, 450),
    user_canonical: cleanString(obj.userCanonical, 450),
    last_crawl_time: stamp && !Number.isNaN(Date.parse(stamp)) ? stamp : null,
    inspected_at: inspectedAt,
    source: "gsc_url_inspection",
  };
}

/** Public sitemap families vetted by their source routes. This is intentionally
 * separate from the blog-only legacy helper: the input section must match its
 * canonical route shape; never inspect private/login/admin URLs just because
 * a malformed sitemap advertises them. */
export type PublicSitemapSection =
  | "pages" | "clubs" | "sessions" | "blog" | "articles"
  | "sports" | "products" | "venues";

export type PublicSitemapSource = { section: PublicSitemapSection; xml: string };

const publiclyRoutable: Record<PublicSitemapSection, RegExp> = {
  pages: /^\/(?:[a-z0-9][a-z0-9-]*)?$/,
  clubs: /^\/club\/[a-z0-9][a-z0-9-]*$/,
  sessions: /^\/session\/[a-z0-9][a-z0-9-]*$/,
  blog: /^\/blog(?:\/[a-z0-9][a-z0-9-]*)?$/,
  articles: /^\/blog\/[a-z0-9][a-z0-9-]*$/,
  sports: /^\/sports\/[a-z0-9][a-z0-9-]*(?:\/[a-z0-9][a-z0-9-]*)?$/,
  products: /^\/product\/[a-z0-9][a-z0-9-]*$/,
  venues: /^\/venues\/[a-z0-9][a-z0-9-]*$/,
};

// QA probes are intentionally kept out of Google's public discovery workflow.
// A source page can still be viewed by an authenticated QA tester.
const probeSlug = /^(?:qa|test|probe|fixture)(?:[-_]|$)/i;
const reservedPublicRoots = new Set([
  "admin", "account", "auth", "login", "register", "logout", "profile",
  "checkout", "settings", "dashboard", "internal", "api", "my-sessions",
]);

export function canonicalPublicSitemapUrls(sources: PublicSitemapSource[]): string[] {
  const found = new Set<string>();
  for (const { section, xml } of sources) {
    if (xml.length > 2_000_000 || !/<urlset\b/.test(xml)) continue;
    const allow = publiclyRoutable[section];
    if (!allow) continue;
    for (const match of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      try {
        const parsed = new URL(match[1].replaceAll("&amp;", "&"));
        if (parsed.origin !== INDEX_MONITOR_ORIGIN || parsed.search || parsed.hash
          || parsed.username || parsed.password || parsed.port) continue;
        const pathname = parsed.pathname.replace(/\/$/, "") || "/";
        if (pathname.length > 240 || !allow.test(pathname)) continue;
        const pieces = pathname.split("/").filter(Boolean);
        if (reservedPublicRoots.has(pieces[0] ?? "")) continue;
        if ((section === "sessions" || section === "products" || section === "clubs")
          && probeSlug.test(pieces[1] ?? "")) continue;
        found.add(INDEX_MONITOR_ORIGIN + (pathname === "/" ? "/" : pathname));
      } catch { /* Untrusted sitemap loc: skip without throwing or SSRF. */ }
    }
  }
  return [...found].sort();
}
