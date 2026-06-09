/**
 * Regression: sitemap entries must surface `lastmod` derived from
 * row.updated_at so editing a club/session/article bumps the value.
 */
import { describe, it, expect } from "vitest";
import { renderUrlset, type SitemapEntry } from "@/lib/sitemap-shared";

async function bodyOf(res: Response) {
  return await res.text();
}

describe("sitemap lastmod", () => {
  it("includes <lastmod> taken from updated_at-style ISO date", async () => {
    const entries: SitemapEntry[] = [
      { path: "/club/foo", lastmod: "2026-06-01", changefreq: "weekly" },
      { path: "/session/bar", lastmod: "2026-06-09", changefreq: "daily" },
    ];
    const xml = await bodyOf(renderUrlset(entries));
    expect(xml).toContain("<loc>https://ilwirsports.app/club/foo</loc>");
    expect(xml).toContain("<lastmod>2026-06-01</lastmod>");
    expect(xml).toContain("<lastmod>2026-06-09</lastmod>");
  });

  it("omits <lastmod> when entry has none (no fake freshness)", async () => {
    const xml = await bodyOf(renderUrlset([{ path: "/foo" }]));
    expect(xml).not.toContain("<lastmod>");
  });

  it("simulates an edit → lastmod advances", async () => {
    const before = await bodyOf(renderUrlset([{ path: "/club/x", lastmod: "2026-01-01" }]));
    const after = await bodyOf(renderUrlset([{ path: "/club/x", lastmod: "2026-06-09" }]));
    expect(before).toContain("2026-01-01");
    expect(after).toContain("2026-06-09");
    expect(after).not.toContain("2026-01-01");
  });
});
