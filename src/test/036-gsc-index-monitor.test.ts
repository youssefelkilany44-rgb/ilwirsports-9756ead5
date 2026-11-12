import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  canonicalBlogSitemapUrls, dailyInspectionBatch, prioritizedInspectionBatch, normalizeIndexInspection,
  INDEX_MONITOR_DAILY_LIMIT,
} from "@/lib/seo-index-monitor-policy";

const file = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const base = "https://ilwirsports.app";
const site = (urls: string[]) => `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => `<url><loc>${url}</loc></url>`).join("")}</urlset>`;

describe("Spec 036 / bounded daily Search Console URL inspection", () => {
  it("reads only eligible canonical article/blog URLs from actual child sitemaps", () => {
    const candidates = canonicalBlogSitemapUrls([
      site([
        base + "/blog",
        base + "/blog/how-to-host-your-first-sports-session",
        base + "/blog/obsidian-guide",
        base + "/blog/obsidian-guide",
        base + "/blog/obsidian-guide?utm_source=spam",
        "https://lookalike.example/blog/obsidian-guide",
        base + "/admin/articles/draft",
        base + "/blog/../../admin",
        base + "/blog/suspicious%2Fpath",
      ]),
      site([base + "/blog/another-story"]),
    ]);
    expect(candidates).toEqual([
      base + "/blog",
      base + "/blog/another-story",
      base + "/blog/how-to-host-your-first-sports-session",
      base + "/blog/obsidian-guide",
    ]);
  });
  it("fails closed on invalid child documents and huge XML", () => {
    expect(canonicalBlogSitemapUrls(["<html><loc>https://ilwirsports.app/blog/private</loc></html>"])).toEqual([]);
    expect(canonicalBlogSitemapUrls(["x".repeat(2_000_001)])).toEqual([]);
  });
  it("rotates across ALL eligible URLs with bounded daily batches", () => {
    const urls = Array.from({ length: 19 }, (_, i) => base + "/blog/guide-" + i);
    const observed = new Set<string>();
    for (let day = 1; day <= 19; day++) {
      const key = `2026-11-${String(day).padStart(2, "0")}`;
      const batch = dailyInspectionBatch(urls, key);
      expect(batch.length).toBe(INDEX_MONITOR_DAILY_LIMIT);
      expect(new Set(batch).size).toBe(batch.length);
      for (const url of batch) observed.add(url);
    }
    expect(observed.size).toBe(19);
    expect(dailyInspectionBatch(urls, "not-a-day")).toEqual([]);
    expect(dailyInspectionBatch([], "2026-11-10")).toEqual([]);
  });
  it("prioritizes never-inspected eligible articles but preserves global coverage", () => {
    const articles = Array.from({ length: 12 }, (_, i) => base + "/blog/new-guide-" + i);
    const other = Array.from({ length: 30 }, (_, i) => base + "/session/game-" + i);
    const observed = [
      { url: articles[0], inspected_at: "2026-11-12T00:00:00Z", verdict: "NEUTRAL" },
      { url: articles[1], inspected_at: "2026-11-12T00:00:00Z", verdict: "PASS" },
    ];
    const batch = prioritizedInspectionBatch(
      [...articles, ...other], [...articles, "https://attacker.test/blog/steal"],
      observed, "2026-11-13",
    );
    expect(batch.length).toBe(8);
    expect(new Set(batch).size).toBe(8);
    expect(batch.filter((url) => articles.includes(url)).length).toBeGreaterThanOrEqual(4);
    expect(batch.slice(0, 4)).toEqual(articles.filter((url) => ![articles[0], articles[1]].includes(url)).sort().slice(0, 4));
    expect(batch).not.toContain(articles[0]);
    expect(batch).not.toContain(articles[1]);
    expect(batch.every((url) => [...articles, ...other].includes(url))).toBe(true);
    expect(prioritizedInspectionBatch(articles, articles, [], "invalid-day")).toEqual([]);
  });

  it("holds recently inspected URLs for 7 days and indexed PASS for 30 days", () => {
    const urls = [base + "/blog/a", base + "/blog/b", base + "/blog/c"];
    const observations = [
      { url: urls[0], inspected_at: "2026-11-08T00:00:00Z", verdict: "NEUTRAL" },
      { url: urls[1], inspected_at: "2026-11-01T00:00:00Z", verdict: "PASS" },
      { url: urls[2], inspected_at: "2026-10-15T00:00:00Z", verdict: "PASS" },
    ];
    expect(prioritizedInspectionBatch(urls, urls, observations, "2026-11-13", 3)).toEqual([]);
    const overdue = prioritizedInspectionBatch(urls, urls, observations, "2026-11-15", 3);
    expect(overdue).toContain(urls[0]);
    expect(overdue).toContain(urls[2]);
    expect(overdue).not.toContain(urls[1]);
  });

  it("saves Google-reported status only when a real result exists", () => {
    const url = base + "/blog/obsidian-guide";
    const at = "2026-11-10T08:00:00.000Z";
    const status = normalizeIndexInspection(url, { inspectionResult: {
      indexStatusResult: {
        verdict: "PASS", coverageState: "Submitted and indexed",
        robotsTxtState: "ALLOWED", googleCanonical: url,
        userCanonical: url, lastCrawlTime: "2026-11-08T08:00:00Z",
      },
    } }, at);
    expect(status?.verdict).toBe("PASS");
    expect(status?.coverage_state).toBe("Submitted and indexed");
    expect(status?.source).toBe("gsc_url_inspection");
    expect(normalizeIndexInspection(url, {}, at)).toBeNull();
    expect(normalizeIndexInspection(url, { inspectionResult: {} }, at)).toBeNull();
    expect(normalizeIndexInspection(url, { inspectionResult: { indexStatusResult: { verdict: "SOMETHING_NEW" } } }, at)?.verdict).toBe("UNKNOWN");
  });
  it("cron route is authenticated, small, and uses inspection NOT restricted Indexing API", () => {
    const route = file("src/routes/api/public/hooks/gsc-index-monitor.ts");
    expect(route).toContain("await requireCronAuth(request)");
    expect(route).toContain('"/v1/urlInspection/index:inspect"');
    expect(route).toContain("for (let i = 0; i < batch.length && !rateLimited; i += 4)");
    expect(route).toContain("private_monitor_storage_unavailable");
    expect(route).toContain("prioritizedInspectionBatch");
    expect(route).toContain("dailyInspectionBatch(eligible, today)");
    expect(route).toContain("uninspected_articles_first");
    expect(route).not.toContain("urlNotifications:publish");
  });
  it("migration preserves privacy and never changes article publication state", () => {
    const sql = file("supabase/migrations/20261110092000_spec036_gsc_index_monitor.sql");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("REVOKE ALL ON public.seo_index_inspections FROM PUBLIC, anon, authenticated");
    expect(sql).toContain("ilwir-gsc-index-monitor");
    expect(sql).not.toContain("UPDATE public.articles");
    expect(sql).not.toContain("TRUNCATE");
  });
  it("inspection storage admits only vetted public sitemap families, never admin, QA, query or foreign URLs", () => {
    const sql = file("supabase/migrations/20261113070500_spec036_gsc_all_public_route_inspection.sql");
    expect(sql).toContain("VALIDATE CONSTRAINT seo_index_inspections_url_check");
    expect(sql).toContain("COMMENT ON CONSTRAINT seo_index_inspections_url_check");
    expect(sql).not.toContain("UPDATE public.articles");
    expect(sql).not.toContain("TRUNCATE");
    const allowedPattern = sql.match(/AND url ~ '([^']+)'/)?.[1];
    const rejectedPatterns = [...sql.matchAll(/AND url !~ '([^']+)'/g)].map((m) => m[1]);
    expect(allowedPattern).toBeTruthy();
    expect(rejectedPatterns).toHaveLength(2);
    const allowed = new RegExp(allowedPattern!);
    const denied = rejectedPatterns.map((pattern) => new RegExp(pattern));
    const accepted = (url: string) => url.length <= 450 && allowed.test(url) && denied.every((re) => !re.test(url));
    for (const route of ["/", "/blog", "/blog/guide", "/about", "/club/public-club",
      "/session/public-match", "/sports/futsal/kuala-lumpur", "/product/official-jersey", "/venues/public-court"]) {
      expect(accepted(base + route)).toBe(true);
    }
    for (const url of [base + "/admin", base + "/checkout", base + "/session/qa-fixture",
      base + "/club/test-team", base + "/blog/guide?utm_source=x",
      base + "/session/id#hash", "https://other.example/blog/guide"]) {
      expect(accepted(url)).toBe(false);
    }
  });

  it("admin status shows unavailable rather than fictional success before migration", () => {
    const source = file("src/lib/article-agent-status.functions.ts");
    const ui = file("src/routes/admin.article-agent.tsx");
    expect(source).toContain("indexMonitorAvailable: !indexInspections.error");
    expect(ui).toContain("No Google URL Inspection observations recorded yet");
    expect(ui).toContain("not a ranking guarantee");
  });
});
