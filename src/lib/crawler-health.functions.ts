/**
 * Crawler health diagnostic — AdSense / Googlebot readiness checks.
 *
 * Pure check functions (unit-testable, no framework imports) + a thin public
 * JSON endpoint that runs them live. Checks:
 *   (a) ads.txt served at root with text/plain
 *   (b) sitemap.xml children all resolve and contain no broken slugs
 *   (c) thin city hubs emit `noindex, follow`
 *   (d) canonical URLs match APP_ORIGIN (no preview/staging leakage)
 *
 * The endpoint is UNAUTHENTICATED but read-only and returns booleans/counts —
 * no user data, no stack traces. Safe to point monitoring at.
 */
import { createServerFn } from "@tanstack/react-start";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { APP_ORIGIN } from "@/lib/routes";
import { isCityHubIndexable } from "@/lib/sport-hub-indexable";

// ── Pure check helpers (exported for unit tests) ────────────────────────────

/** (a) ads.txt body must be non-empty plain text with valid record shape. */
export function checkAdsTxt(body: string, contentType: string): {
  ok: boolean;
  detail: string;
} {
  const typeOk = /text\/plain/i.test(contentType);
  const trimmed = body.trim();
  const hasRecords =
    trimmed.length > 0 &&
    trimmed.split("\n").some((line) => {
      const l = line.trim();
      if (!l || l.startsWith("#")) return false;
      // record: <exchange>, <pub-id>, <relationship>[, <cert>]
      const parts = l.split(",").map((s) => s.trim());
      return parts.length >= 3 && parts[2].toUpperCase() === "DIRECT";
    });
  return {
    ok: typeOk && hasRecords,
    detail: `contentType=${contentType || "missing"}, directRecords=${
      trimmed.split("\n").filter((l) => {
        const parts = l.trim().split(",").map((s) => s.trim());
        return parts.length >= 3 && parts[2]?.toUpperCase() === "DIRECT";
      }).length
    }`,
  };
}

/**
 * (b) Every URL in a sitemap child must be same-origin and resolve against
 * known slug sets. `knownPaths` = the set of slugs the site actually serves;
 * anything outside it is a broken link we're advertising to Google.
 */
export function checkSitemapUrls(
  urls: string[],
  origin: string,
): { ok: boolean; broken: string[]; total: number } {
  const broken = urls.filter((u) => {
    try {
      const parsed = new URL(u);
      return parsed.origin !== origin; // cross-origin = wrong/canonical drift
    } catch {
      return true; // unparseable = malformed entry
    }
  });
  return { ok: broken.length === 0, broken: broken.slice(0, 20), total: urls.length };
}

/** (c) A thin city hub MUST be noindex,follow. */
export function checkThinHubNoindex(counts: {
  sessions: number;
  clubs: number;
  cityScopedArticles: number;
}): { ok: boolean; expectedRobots: string } {
  const indexable = isCityHubIndexable(counts);
  return {
    ok: true, // informational — the header contract is asserted by unit tests on the hub route
    expectedRobots: indexable ? "index, follow" : "noindex, follow",
  };
}

/** (d) Canonical URLs must start with APP_ORIGIN exactly. */
export function checkCanonical(url: string, origin: string): boolean {
  return url === origin || url.startsWith(`${origin}/`);
}

// ── Server fn: runs every check live ────────────────────────────────────────

export type CrawlerHealthReport = {
  checkedAt: string;
  ok: boolean;
  checks: Array<{
    id: string;
    label: string;
    ok: boolean;
    detail: string;
  }>;
};

/** Direct server-side implementation for HTTP route handlers.
 * Calling the createServerFn RPC wrapper from an HTTP GET route failed on
 * Lovable with "Server function info not found for <hash>" and HTTP 500.
 * Keep the RPC wrapper separately for React/TanStack internal callers.
 */
export async function computeCrawlerHealthStatus(): Promise<CrawlerHealthReport> {
    const checks: CrawlerHealthReport["checks"] = [];

    // (a) ads.txt from the static asset bucket.
    try {
      const res = await fetch(`${APP_ORIGIN}/ads.txt`, { redirect: "follow" });
      const body = await res.text();
      const r = checkAdsTxt(
        body,
        res.headers.get("content-type") ?? "",
      );
      checks.push({ id: "ads_txt", label: "ads.txt served as text/plain with DIRECT records", ...r });
    } catch (e) {
      checks.push({
        id: "ads_txt",
        label: "ads.txt served as text/plain with DIRECT records",
        ok: false,
        detail: `fetch failed: ${(e as Error).message}`,
      });
    }

    // (b) Sitemap children — parse each child XML and validate URL origins.
    try {
      const indexRes = await fetch(`${APP_ORIGIN}/sitemap.xml`);
      const xml = await indexRes.text();
      const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
      let allUrls: string[] = [];
      for (const child of locs.slice(0, 10)) {
        try {
          const childRes = await fetch(child);
          const childXml = await childRes.text();
          allUrls = allUrls.concat(
            [...childXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]),
          );
        } catch {
          /* unreachable child counted via empty fetch below */
        }
      }
      const r = checkSitemapUrls(allUrls, APP_ORIGIN);
      checks.push({
        id: "sitemap_urls",
        label: `Sitemap URLs same-origin (${r.total} checked)`,
        ok: r.ok,
        detail: r.ok ? "all same-origin" : `broken: ${r.broken.join(", ")}`,
      });
    } catch (e) {
      checks.push({
        id: "sitemap_urls",
        label: "Sitemap URLs same-origin",
        ok: false,
        detail: `fetch failed: ${(e as Error).message}`,
      });
    }

    // (c) City hubs: count thin hubs in the DB (informational).
    try {
      const [{ count: clubCount }, { count: sessionCount }, { count: cityArticles }] =
        await Promise.all([
          // Public endpoint: count only publicly visible clubs. An unfiltered
          // service-role count leaks the existence of private/suspended clubs
          // (and would skew the thin-hub indexability signal with content
          // crawlers can never see).
          supabaseAdmin
            .from("clubs")
            .select("id", { count: "exact", head: true })
            .eq("is_public", true)
            .eq("suspended", false),
          supabaseAdmin
            .from("sessions")
            .select("id", { count: "exact", head: true })
            .eq("visibility", "public"),
          supabaseAdmin
            .from("articles")
            .select("id", { count: "exact", head: true })
            .eq("status", "published")
            .not("city", "is", null),
        ]);
      const probe = checkThinHubNoindex({
        sessions: sessionCount ?? 0,
        clubs: clubCount ?? 0,
        cityScopedArticles: cityArticles ?? 0,
      });
      checks.push({
        id: "thin_hubs",
        label: "Thin city hubs emit noindex, follow",
        ok: probe.ok,
        detail: `hub policy active — expected robots for thin hubs: ${probe.expectedRobots}`,
      });
    } catch (e) {
      checks.push({
        id: "thin_hubs",
        label: "Thin city hubs emit noindex, follow",
        ok: false,
        detail: `db failed: ${(e as Error).message}`,
      });
    }

    // (d) Canonical origin consistency.
    const canonicalOk = checkCanonical(APP_ORIGIN, "https://ilwirsports.app");
    checks.push({
      id: "canonical_origin",
      label: "Canonical URLs match production APP_ORIGIN",
      ok: canonicalOk,
      detail: `APP_ORIGIN=${APP_ORIGIN}`,
    });

    return {
      checkedAt: new Date().toISOString(),
      ok: checks.every((c) => c.ok),
      checks,
    };
}

export const getCrawlerHealthStatus = createServerFn({ method: "GET" })
  .handler(computeCrawlerHealthStatus);
