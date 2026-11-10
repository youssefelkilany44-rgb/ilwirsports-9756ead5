import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  canonicalBlogSitemapUrls, dailyInspectionBatch, normalizeIndexInspection,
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
  it("admin status shows unavailable rather than fictional success before migration", () => {
    const source = file("src/lib/article-agent-status.functions.ts");
    const ui = file("src/routes/admin.article-agent.tsx");
    expect(source).toContain("indexMonitorAvailable: !indexInspections.error");
    expect(ui).toContain("No Google URL Inspection observations recorded yet");
    expect(ui).toContain("not a ranking guarantee");
  });
});
