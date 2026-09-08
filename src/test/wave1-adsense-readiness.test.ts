import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { collectAudit, summarizeAudit } from "../../scripts/adsense-content-audit.mjs";

const blogIndex = readFileSync("src/routes/blog.index.tsx", "utf8");

function response(body: string, status = 200, headers: Record<string, string> = {}) {
  return new Response(body, { status, headers });
}

describe("Wave 1 AdSense readiness audit", () => {
  it("flags an advertised empty sitemap without counting it as submitted content", async () => {
    const pages = new Map<string, Response>([
      [
        "https://fixture.test/sitemap.xml",
        response(
          "<sitemapindex><sitemap><loc>https://fixture.test/sitemap-pages.xml</loc></sitemap><sitemap><loc>https://fixture.test/sitemap-articles.xml</loc></sitemap></sitemapindex>",
        ),
      ],
      [
        "https://fixture.test/sitemap-pages.xml",
        response(
          "<urlset><url><loc>https://fixture.test/short</loc></url><url><loc>https://fixture.test/broken</loc></url></urlset>",
        ),
      ],
      ["https://fixture.test/sitemap-articles.xml", response("<urlset></urlset>")],
      ["https://fixture.test/short", response("<html><title>Short</title><p>real</p></html>")],
      ["https://fixture.test/broken", response("upstream unavailable", 503)],
    ]);

    const result = await collectAudit({
      target: "https://fixture.test",
      perSection: 6,
      fetchImpl: async (url) => pages.get(url) ?? response("missing fixture", 404),
      sleepImpl: async () => undefined,
    });

    expect(result.totalDeclared).toBe(2);
    expect(result.flags.emptySections).toEqual(["sitemap-articles"]);
    expect(result.report.find((section) => section.section === "sitemap-articles")?.declared).toBe(
      0,
    );
    expect(result.sampledThin).toBe(1);
    expect(result.sampledOk).toBe(1);
    expect(result.flags.failedPages).toEqual(["https://fixture.test/broken"]);
    expect(result.estimatedThin).toBeNull();
    expect(result.exitCode).toBe(1);
  });

  it("does not turn an empty report or failed response into a false green count", () => {
    const result = summarizeAudit([
      {
        section: "sitemap-pages",
        sectionStatus: 200,
        sectionRobotsTag: "",
        declared: 1,
        sampled: 1,
        sampledOk: 0,
        thin: 0,
        sparse: 0,
        pages: [
          {
            url: "https://fixture.test/failed",
            status: 503,
            chars: 12,
            title: "",
            description: "",
            robotsTag: "",
          },
        ],
      },
      {
        section: "sitemap-empty",
        sectionStatus: 200,
        sectionRobotsTag: "",
        declared: 0,
        sampled: 0,
        sampledOk: 0,
        thin: 0,
        sparse: 0,
        pages: [],
      },
    ]);

    expect(result.totalDeclared).toBe(1);
    expect(result.sampled).toBe(1);
    expect(result.sampledOk).toBe(0);
    expect(result.sampledThin).toBe(0);
    expect(result.estimatedThin).toBeNull();
    expect(result.blockingFindings).toEqual([
      "empty sitemap: sitemap-empty",
      "page HTTP 503: https://fixture.test/failed",
    ]);
    expect(result.exitCode).toBe(1);
  });

  it("fails clearly when the sitemap index itself is unavailable", async () => {
    await expect(
      collectAudit({
        target: "https://fixture.test",
        fetchImpl: async () => response("temporarily unavailable", 503),
        sleepImpl: async () => undefined,
      }),
    ).rejects.toThrow("sitemap index HTTP 503");
  });

  it("keeps the blog index descriptive instead of asserting unsupported market or first-hand claims", () => {
    expect(blogIndex).not.toMatch(/Padel is exploding|experienced ILWIR hosts/);
    expect(blogIndex).toContain("A practical guide to finding a padel court in Malaysia");
    expect(blogIndex).toContain("Plan pricing, RSVPs and no-shows with a clear host checklist");
  });
});
