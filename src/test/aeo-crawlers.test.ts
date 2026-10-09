import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const robots = readFileSync("public/robots.txt", "utf8");
// Spec 019 T207: public/llms.txt became the dynamic /llms.txt route; the curated
// copy now lives in src/lib/llms-static.ts (generated verbatim from the old file).
const llms = readFileSync("src/lib/llms-static.ts", "utf8");

// AI answer-engine / citation crawlers we explicitly welcome to public content.
const AI_CRAWLERS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-Web",
  "PerplexityBot",
  "Google-Extended",
  "Applebot-Extended",
];

// Private surfaces every crawler group (incl. AI) must keep out of.
const PRIVATE = ["/admin", "/api/", "/checkout", "/cart"];

/** Extract the directive lines for a given `User-agent:` group from robots.txt. */
function groupFor(agent: string): string[] {
  const lines = robots.split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim() === `User-agent: ${agent}`);
  if (start === -1) return [];
  const out: string[] = [];
  for (let i = start + 1; i < lines.length; i++) {
    const l = lines[i].trim();
    if (l.startsWith("User-agent:")) break;
    if (l === "" || l.startsWith("#")) continue;
    out.push(l);
  }
  return out;
}

describe("AEO/GEO — robots.txt welcomes AI crawlers but protects private routes", () => {
  it.each(AI_CRAWLERS)("declares an explicit group for %s", (agent) => {
    expect(robots).toContain(`User-agent: ${agent}`);
  });

  it.each(AI_CRAWLERS)("%s is allowed to crawl public content", (agent) => {
    expect(groupFor(agent)).toContain("Allow: /");
  });

  it.each(AI_CRAWLERS)("%s is blocked from every private surface", (agent) => {
    const group = groupFor(agent).join("\n");
    for (const p of PRIVATE) {
      expect(group).toMatch(new RegExp(`Disallow: ${p.replace(/[/]/g, "\\/")}`));
    }
  });

  it("still lets the default agent index public content", () => {
    expect(groupFor("*")).toContain("Allow: /");
  });

  // The file comments require each AI group to re-declare the same private
  // disallows as `*` (robots.txt groups do not inherit). This guards the drift
  // where AI crawlers were left free to index /poster-qa, /my-reports, /verify/,
  // /lovable/, /gallery, etc.
  const defaultDisallows = groupFor("*").filter((l) => l.startsWith("Disallow:"));
  it.each(AI_CRAWLERS)("%s mirrors every private Disallow from the default group", (agent) => {
    const group = groupFor(agent);
    for (const directive of defaultDisallows) {
      expect(group).toContain(directive);
    }
  });

  it("publishes a sitemap", () => {
    expect(robots).toContain("Sitemap: https://ilwirsports.app/sitemap.xml");
  });
});

describe("AEO/GEO — llms.txt surfaces the store, sizing and the 5 pillars", () => {
  it("links the store", () => {
    expect(llms).toContain("(/store)");
  });

  it("states the standardized XS–6XL size matrix", () => {
    expect(llms).toContain("XS–6XL");
  });

  it("lists the three ILWIR Home Kit packages", () => {
    for (const pkg of ["Signal Jersey", "Match Kit", "Complete System"]) {
      expect(llms).toContain(pkg);
    }
  });

  it("mentions XP Power-Ups", () => {
    expect(llms).toMatch(/XP Power-?Ups/i);
  });

  it("documents all 5 canonical pillars", () => {
    for (const pillar of ["Iman", "Leadership", "Workrate", "Ikhlas", "Respect"]) {
      expect(llms).toContain(pillar);
    }
  });
});
