/**
 * R69: public crawler-health must not call a generated TanStack RPC wrapper
 * from inside an HTTP route (live 500 "Server function info not found").
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const counts: Record<string, number> = { clubs: 5, sessions: 12, articles: 7 };
      const q = {
        select: () => q,
        eq: () => q,
        not: () => q,
        then: (resolve: (v: { count: number }) => void) =>
          resolve({ count: counts[table] ?? 0 }),
      };
      return q;
    },
  },
}));

import { computeCrawlerHealthStatus } from "@/lib/crawler-health.functions";

const publisher = "google.com, pub-8601180242474373, DIRECT, f08c47fec0942fa0";

function installFetch({ badSitemap = false }: { badSitemap?: boolean } = {}) {
  const mocked = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("/ads.txt")) {
      return new Response(publisher, { headers: { "content-type": "text/plain" } });
    }
    if (url.endsWith("/sitemap.xml")) {
      return new Response(
        '<sitemapindex><sitemap><loc>https://ilwirsports.app/sitemap-test.xml</loc></sitemap></sitemapindex>',
        { headers: { "content-type": "application/xml" } },
      );
    }
    if (url.endsWith("/sitemap-test.xml")) {
      return new Response(
        badSitemap
          ? '<urlset><url><loc>https://other.example/private</loc></url></urlset>'
          : '<urlset><url><loc>https://ilwirsports.app/blog/verified</loc></url></urlset>',
        { headers: { "content-type": "application/xml" } },
      );
    }
    throw new Error("unexpected fetch " + url);
  });
  vi.stubGlobal("fetch", mocked);
  return mocked;
}
afterEach(() => vi.unstubAllGlobals());

describe("R69 crawler-health direct server implementation", () => {
  it("HTTP route executes local implementation, never the hashed RPC wrapper", () => {
    const src = readFileSync(resolve(process.cwd(), "src/routes/api.crawler-health.ts"), "utf8");
    expect(src).toContain("await computeCrawlerHealthStatus()");
    expect(src).not.toContain("await getCrawlerHealthStatus()");
    expect(src).toContain('error: "crawler_health_unavailable"');
  });

  it("returns complete health report from mockable internal checks", async () => {
    const fake = installFetch();
    const report = await computeCrawlerHealthStatus();
    expect(report.ok).toBe(true);
    expect(report.checks.map((c) => c.id)).toEqual([
      "ads_txt", "sitemap_urls", "thin_hubs", "canonical_origin",
    ]);
    expect(report.checks.every((c) => c.ok)).toBe(true);
    expect(fake).toHaveBeenCalledTimes(3);
  });

  it("reports wrong-origin sitemap as unhealthy instead of silently succeeding", async () => {
    installFetch({ badSitemap: true });
    const report = await computeCrawlerHealthStatus();
    expect(report.ok).toBe(false);
    expect(report.checks.find((c) => c.id === "sitemap_urls")?.detail)
      .toContain("other.example");
  });
});
