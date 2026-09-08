import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
// The audit script is ESM JS without adjacent .d.ts; pin the surface this test uses.
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-expect-error JS module has no declaration file; runtime contract is covered below.
import { collectAudit, summarizeAudit } from "../../scripts/adsense-content-audit.mjs";

type AuditSection = {
  section: string;
  sectionStatus: number;
  sectionRobotsTag: string;
  declared: number;
  sampled: number;
  sampledOk: number;
  thin: number;
  sparse: number;
  pages: Array<{
    url: string;
    status: number;
    chars: number;
    title: string;
    description: string;
    robotsTag: string;
    noindexHtml?: boolean;
  }>;
};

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
      fetchImpl: async (url: string) => pages.get(url) ?? response("missing fixture", 404),
      sleepImpl: async () => undefined,
    });

    expect(result.totalDeclared).toBe(2);
    expect(result.flags.emptySections).toEqual(["sitemap-articles"]);
    expect(
      (result.report as AuditSection[]).find((section) => section.section === "sitemap-articles")
        ?.declared,
    ).toBe(0);
    expect(result.sampledThin).toBe(1);
    expect(result.sampledOk).toBe(1);
    expect(result.flags.failedPages).toEqual(["https://fixture.test/broken"]);
    expect(result.estimatedThin).toBeNull();
    expect(result.exitCode).toBe(1);
  });

  it("does not turn empty reports or failed responses into a false green count", () => {
    const emptyResult = summarizeAudit([]);
    expect(emptyResult.flags.emptyReport).toBe(true);
    expect(emptyResult.estimatedThin).toBeNull();
    expect(emptyResult.exitCode).toBe(1);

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

  it("blocks a failed child sitemap and leaves the estimate incomplete", () => {
    const result = summarizeAudit([
      {
        section: "sitemap-articles",
        sectionStatus: 503,
        sectionRobotsTag: "",
        declared: 0,
        sampled: 0,
        sampledOk: 0,
        thin: 0,
        sparse: 0,
        pages: [],
      },
    ]);

    expect(result.flags.failedSections).toEqual(["sitemap-articles"]);
    expect(result.estimatedThin).toBeNull();
    expect(result.exitCode).toBe(1);
  });

  it("keeps a noindex header on an XML child sitemap diagnostic-only", () => {
    const result = summarizeAudit([
      {
        section: "sitemap-pages",
        sectionStatus: 200,
        sectionRobotsTag: "noindex",
        declared: 1,
        sampled: 1,
        sampledOk: 1,
        thin: 0,
        sparse: 0,
        pages: [
          {
            url: "https://fixture.test/page",
            status: 200,
            chars: 1700,
            title: "Page",
            description: "Description",
            robotsTag: "",
            noindexHtml: false,
          },
        ],
      },
    ]);

    expect(result.flags.noindexedSections).toEqual(["sitemap-pages"]);
    expect(result.blockingFindings).toEqual([]);
    expect(result.exitCode).toBe(0);
  });

  it("blocks noindex on a submitted HTML page", () => {
    const result = summarizeAudit([
      {
        section: "sitemap-pages",
        sectionStatus: 200,
        sectionRobotsTag: "",
        declared: 1,
        sampled: 1,
        sampledOk: 1,
        thin: 0,
        sparse: 0,
        pages: [
          {
            url: "https://fixture.test/noindex",
            status: 200,
            chars: 1700,
            title: "Noindex",
            description: "Description",
            robotsTag: "",
            noindexHtml: true,
          },
        ],
      },
    ]);

    expect(result.flags.noindexedPages).toEqual(["https://fixture.test/noindex"]);
    expect(result.blockingFindings).toEqual(["noindex page: https://fixture.test/noindex"]);
    expect(result.exitCode).toBe(1);
  });

  it("detects a noindex robots meta on submitted HTML", async () => {
    const pages = new Map<string, Response>([
      [
        "https://fixture.test/sitemap.xml",
        response(
          "<sitemapindex><sitemap><loc>https://fixture.test/sitemap-pages.xml</loc></sitemap></sitemapindex>",
        ),
      ],
      [
        "https://fixture.test/sitemap-pages.xml",
        response("<urlset><url><loc>https://fixture.test/noindex</loc></url></urlset>"),
      ],
      [
        "https://fixture.test/noindex",
        response(
          '<html><head><meta name="robots" content="noindex"></head><body>Useful page</body></html>',
        ),
      ],
    ]);

    const result = await collectAudit({
      target: "https://fixture.test",
      fetchImpl: async (url: string) => pages.get(url) ?? response("missing fixture", 404),
      sleepImpl: async () => undefined,
    });

    expect(result.flags.noindexedPages).toEqual(["https://fixture.test/noindex"]);
    expect(result.exitCode).toBe(1);
  });

  it("keeps an ordinary nonempty successful report green", () => {
    const result = summarizeAudit([
      {
        section: "sitemap-pages",
        sectionStatus: 200,
        sectionRobotsTag: "",
        declared: 1,
        sampled: 1,
        sampledOk: 1,
        thin: 0,
        sparse: 0,
        pages: [
          {
            url: "https://fixture.test/page",
            status: 200,
            chars: 1700,
            title: "Page",
            description: "Description",
            robotsTag: "",
            noindexHtml: false,
          },
        ],
      },
    ]);

    expect(result.flags.emptyReport).toBe(false);
    expect(result.estimatedThin).toBe(0);
    expect(result.blockingFindings).toEqual([]);
    expect(result.exitCode).toBe(0);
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
