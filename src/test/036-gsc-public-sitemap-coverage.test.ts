import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  canonicalPublicSitemapUrls, dailyInspectionBatch,
  INDEX_MONITOR_DAILY_LIMIT, type PublicSitemapSection,
} from "@/lib/seo-index-monitor-policy";

const site = "https://ilwirsports.app";
const locs = (paths: string[]) =>
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
  paths.map(p => '<url><loc>' + p + '</loc></url>').join("") + "</urlset>";
const file = (name: string) => readFileSync(resolve(process.cwd(), name), "utf8");

describe("Spec036 A38/A39: all public sitemap families with no QA/private indexing", () => {
  it("collects canonical URLs from all eight advertised section types", () => {
    const rows: Array<[PublicSitemapSection, string[]]> = [
      ["pages", [site + "/", site + "/sessions", site + "/about"]],
      ["clubs", [site + "/club/kuala-lumpur-football-club"]],
      ["sessions", [site + "/session/fun-under-the-sun-social-football-arena-sukan"]],
      ["blog", [site + "/blog", site + "/blog/best-futsal-courts-kuala-lumpur"]],
      ["articles", [site + "/blog/ilwir-obsidian-energy-unyielding-performance-modesty"]],
      ["sports", [site + "/sports/futsal", site + "/sports/football/wangsa-maju"]],
      ["products", [site + "/product/ilwir-obsidian-energy"]],
      ["venues", [site + "/venues/the-campus-ampang-mw6mr50q"]],
    ];
    const found = canonicalPublicSitemapUrls(rows.map(([section, urls]) => ({ section, xml: locs(urls) })));
    expect(found).toHaveLength(12);
    for (const [, paths] of rows) for (const path of paths) expect(found).toContain(path);
    expect(found).toEqual([...found].sort());
  });
  it("rejects deceptive sitemap URLs and QA probes without requests or redirects", () => {
    const sources = [
      { section: "pages" as const, xml: locs([
        site + "/about", site + "/admin", site + "/checkout", site + "/account",
        site + "/settings", site + "/my-sessions", site + "/about?utm_source=spam",
        "http://ilwirsports.app/about", "https://evil.example/about",
        site + "/profile", site + "/about%2Fadmin", site + "/api/public",
        site + "/about#x",
      ]) },
      { section: "sessions" as const, xml: locs([
        site + "/session/qa-v4-sessions-paid-futsal-d-fake-qr-attempt",
        site + "/session/test-fixture-1", site + "/session/genuine-public-session",
        site + "/session/../../admin/login", site + "/session/qa_rig",
      ]) },
      { section: "products" as const, xml: locs([site + "/product/probe-1",site + "/product/real-kit"]) },
      { section: "blog" as const, xml: locs([site + "/blog/valid-guide",site + "/blog/suspect%2fadmin"]) },
    ];
    expect(canonicalPublicSitemapUrls(sources)).toEqual([
      site + "/about", site + "/blog/valid-guide", site + "/product/real-kit", site + "/session/genuine-public-session",
    ]);
  });
  it("does not promote malformed or oversized XML into eligible status", () => {
    expect(canonicalPublicSitemapUrls([
      { section: "pages", xml: "<html><loc>" + site + "/about</loc></html>" },
      { section: "blog", xml: "x".repeat(2_000_001) },
    ])).toEqual([]);
  });
  it("rotates the actual cross-section inventory within daily eight inspection slots", () => {
    const paths = Array.from({ length: 65 }, (_, i) => site + "/venues/place-" + i);
    const src = [{ section: "venues" as const, xml: locs(paths) }];
    const inventory = canonicalPublicSitemapUrls(src);
    const visited = new Set<string>();
    for (let d = 1; d <= 12; d++) {
      const batch = dailyInspectionBatch(inventory, "2026-11-" + String(d).padStart(2,"0"));
      expect(batch.length).toBe(INDEX_MONITOR_DAILY_LIMIT);
      batch.forEach(u => visited.add(u));
    }
    expect(visited.size).toBe(65);
  });
  it("cron uses only approved child sitemaps and Google read-only URL Inspection", () => {
    const code = file("src/routes/api/public/hooks/gsc-index-monitor.ts");
    for (const section of ["pages","clubs","sessions","blog","articles","sports","products","venues"]) {
      expect(code).toContain('"sitemap-' + section + '.xml"');
    }
    expect(code).toContain("canonicalPublicSitemapUrls(sources)");
    expect(code).toContain("dailyInspectionBatch(eligible, today)");
    expect(code).toContain("await requireCronAuth(request)");
    expect(code).not.toContain("urlNotifications:publish");
    expect(code).toContain("public_sitemaps_unavailable");
    expect(code).toContain('"public_canonical_sitemap_urls_only"');
  });
  it("session sitemap excludes synthetic QA, test and probe slugs from Google discovery", () => {
    const code = file("src/routes/sitemap-sessions[.]xml.ts");
    expect(code).toContain('/^(?:qa|test|probe|fixture)[-_]/i.test(s.slug)');
    expect(code).toContain('.eq("visibility", "public")');
    expect(code).toContain('.eq("status", "scheduled")');
  });
});
