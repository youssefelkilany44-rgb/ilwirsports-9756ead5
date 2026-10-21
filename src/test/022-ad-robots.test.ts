/**
 * 022 / lane AD / T100 — robots.txt (FR-050).
 *
 * Two problems:
 *  - the AdSense crawler (Mediapartners-Google) had no group, so it inherited the
 *    wildcard block and could not verify a page for ad review;
 *  - four QA/SEO report files sat in public/ and were crawlable — our own audit
 *    output, indexable, with no user value.
 *
 * robots.txt groups do NOT inherit, so every group must carry the disallows.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const robots = readFileSync("public/robots.txt", "utf8");
const groups = robots.split(/\n(?=User-agent: )/).filter((b) => b.trim().startsWith("User-agent:"));
const QA_FILES = ["/seo-findings.json", "/seo-audit-history.json", "/sport-hub-qa-history.json", "/sport-hub-qa-report.json"];

describe("robots.txt", () => {
  it("has an explicit Mediapartners-Google group", () => {
    const mp = groups.find((g) => g.includes("User-agent: Mediapartners-Google"));
    expect(mp, "the AdSense crawler needs its own group").toBeTruthy();
    expect(mp).toMatch(/Allow: \//);
  });

  it("keeps the private surfaces blocked for the AdSense crawler too", () => {
    const mp = groups.find((g) => g.includes("User-agent: Mediapartners-Google"))!;
    for (const path of ["/admin", "/checkout", "/settings", "/orders", "/gallery"]) {
      expect(mp).toContain(`Disallow: ${path}`);
    }
  });

  it("disallows the QA report files in EVERY group", () => {
    const offenders = groups.filter((g) => !QA_FILES.every((f) => g.includes(`Disallow: ${f}`)));
    expect(offenders.map((g) => g.split("\n")[0])).toEqual([]);
  });

  it("still blocks admin and API for the wildcard", () => {
    const star = groups.find((g) => g.trim().startsWith("User-agent: *"))!;
    expect(star).toContain("Disallow: /admin");
    expect(star).toContain("Disallow: /api/");
  });

  it("advertises the sitemap", () => {
    expect(robots).toContain("Sitemap: https://ilwirsports.app/sitemap.xml");
  });
});
