import { describe, expect, it } from "vitest";
import {
  checkAdsTxt,
  checkSitemapUrls,
  checkThinHubNoindex,
  checkCanonical,
} from "@/lib/crawler-health.functions";
import {
  buildFounderPersonNode,
  FOUNDER_NAME,
  FOUNDER_JOB_TITLE,
  FOUNDER_TITLE,
} from "@/lib/seo-jsonld";
import { isCityHubIndexable } from "@/lib/sport-hub-indexable";

describe("checkAdsTxt — (a) ads.txt served correctly", () => {
  const validBody = "google.com, pub-8601180242474373, DIRECT, f08c47fec0942fa0";

  it("passes with text/plain and a DIRECT record", () => {
    const r = checkAdsTxt(validBody, "text/plain");
    expect(r.ok).toBe(true);
  });

  it("fails when content type is wrong (e.g. HTML error page)", () => {
    const r = checkAdsTxt(validBody, "text/html");
    expect(r.ok).toBe(false);
  });

  it("fails on empty body", () => {
    expect(checkAdsTxt("", "text/plain").ok).toBe(false);
  });

  it("fails when no DIRECT record exists", () => {
    expect(checkAdsTxt("google.com, pub-123, RESELLER", "text/plain").ok).toBe(false);
  });

  it("ignores comment lines but still finds real records", () => {
    const r = checkAdsTxt(`# comment\n${validBody}`, "text/plain;charset=utf-8");
    expect(r.ok).toBe(true);
  });

  it("accepts charset-suffixed text/plain", () => {
    expect(checkAdsTxt(validBody, 'text/plain; charset="utf-8"').ok).toBe(true);
  });
});

describe("checkSitemapUrls — (b) broken slug detection", () => {
  const ORIGIN = "https://ilwirsports.app";

  it("passes when all URLs are same-origin", () => {
    const r = checkSitemapUrls(
      [`${ORIGIN}/blog/a`, `${ORIGIN}/club/x`],
      ORIGIN,
    );
    expect(r.ok).toBe(true);
    expect(r.total).toBe(2);
  });

  it("flags cross-origin URLs as broken (canonical drift)", () => {
    const r = checkSitemapUrls([`${ORIGIN}/blog/a`, "https://staging.example.com/blog/b"], ORIGIN);
    expect(r.ok).toBe(false);
    expect(r.broken).toContain("https://staging.example.com/blog/b");
  });

  it("flags malformed URLs", () => {
    const r = checkSitemapUrls(["not-a-url"], ORIGIN);
    expect(r.ok).toBe(false);
  });

  it("empty sitemap counts as ok (nothing broken)", () => {
    expect(checkSitemapUrls([], ORIGIN).ok).toBe(true);
  });
});

describe("checkThinHubNoindex — (c) thin hub robots contract", () => {
  it("thin hubs get noindex, follow", () => {
    const r = checkThinHubNoindex({ sessions: 0, clubs: 0, cityScopedArticles: 0 });
    expect(r.expectedRobots).toBe("noindex, follow");
  });

  it("hubs with real sessions stay indexable", () => {
    const r = checkThinHubNoindex({ sessions: 3, clubs: 0, cityScopedArticles: 0 });
    expect(r.expectedRobots).toBe("index, follow");
  });

  it("mirrors the canonical indexability predicate", () => {
    // The diagnostic must never disagree with the route's actual gate.
    const cases = [
      { sessions: 0, clubs: 1, cityScopedArticles: 0 },
      { sessions: 0, clubs: 0, cityScopedArticles: 2 },
      { sessions: 0, clubs: 0, cityScopedArticles: 0 },
    ];
    for (const c of cases) {
      expect(checkThinHubNoindex(c).expectedRobots.startsWith(isCityHubIndexable(c) ? "index" : "noindex")).toBe(true);
    }
  });
});

describe("checkCanonical — (d) APP_ORIGIN consistency", () => {
  const PROD = "https://ilwirsports.app";

  it("accepts exact origin and origin-prefixed paths", () => {
    expect(checkCanonical(PROD, PROD)).toBe(true);
    expect(checkCanonical(`${PROD}/blog/x`, PROD)).toBe(true);
  });

  it("rejects preview/staging origins", () => {
    expect(checkCanonical("https://preview.ilwirsports.app", PROD)).toBe(false);
    expect(checkCanonical("http://localhost:3000", PROD)).toBe(false);
  });

  it("rejects lookalike domains (prefix must be followed by / or nothing)", () => {
    // e.g. https://ilwirsports.app.evil.io must NOT pass
    expect(checkCanonical("https://ilwirsports.app.evil.io", PROD)).toBe(false);
  });
});

describe("founder Person JSON-LD — E-E-A-T entity", () => {
  it("carries the founder byline contract values", () => {
    expect(FOUNDER_NAME).toBe("Yusuf Hatem");
    expect(FOUNDER_TITLE).toBe("Founder, ILWIR Sports");
  });

  it("builds a schema.org Person linked to the org", () => {
    const node = buildFounderPersonNode() as Record<string, unknown>;
    expect(node["@type"]).toBe("Person");
    expect(node.name).toBe(FOUNDER_NAME);
    expect(node.jobTitle).toBe(FOUNDER_JOB_TITLE);
    expect(node.worksFor).toBeDefined();
    expect(String(node["@id"])).toContain("#founder");
  });
});
