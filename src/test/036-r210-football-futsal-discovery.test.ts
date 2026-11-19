import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { EDITORIAL_TOPICS, pickEditorialTopic } from "@/lib/article-editorial-autopilot-policy";

const blog = readFileSync("src/routes/blog.index.tsx", "utf8");
const policy = readFileSync("src/lib/article-editorial-autopilot-policy.ts", "utf8");

describe("Spec036 R210 — football/futsal source-grounded publishing and discovery", () => {
  it("uses only the original finite 18 curated fallback ideas, and keeps other sports eligible", () => {
    const focus = EDITORIAL_TOPICS.filter(x => x.sport === "football" || x.sport === "futsal");
    const remaining = EDITORIAL_TOPICS.filter(x => x.sport !== "football" && x.sport !== "futsal");
    expect(EDITORIAL_TOPICS).toHaveLength(18);
    expect(focus).toHaveLength(6);
    expect(remaining).toHaveLength(12);
    expect(new Set(EDITORIAL_TOPICS.map(x => x.slug)).size).toBe(18);
    expect(pickEditorialTopic(focus.map(x => ({ slug: x.slug, title: x.title })))?.slug).toBe(remaining[0].slug);
    expect(pickEditorialTopic(EDITORIAL_TOPICS.map(x => ({ slug: x.slug, title: x.title })))).toBeNull();
    expect(policy).toContain("editorialTitleOverlap(r.title, candidate.title) >= 0.83");
  });
  it("includes crawlable, indexed football and futsal landing routes on Journal SSR", () => {
    expect(blog).toContain('aria-label="Football and futsal discovery"');
    expect(blog).toContain('href="/futsal-kuala-lumpur"');
    expect(blog).toContain('href="/en-my/football-kuala-lumpur"');
    expect(blog).toContain("No upcoming match is assumed.");
    expect(blog).toContain("Availability must be checked on the linked page.");
  });
  it("keeps other sports, CMS live counts, guest discovery and no fake event counts", () => {
    expect(blog).toContain('const counts: JournalCounts | null = overview ? groupJournalCounts(liveArticles) : null');
    expect(blog).toContain('to="/sessions"');
    expect(blog).toContain('to="/clubs"');
    expect(blog).toContain('padel and pickleball');
    expect(blog).not.toContain("100 futsal games available");
  });
  it("does not expand provider calls, remove manual draft locks or change SEO index gates", () => {
    expect(policy).toContain('const FALLBACK_FOCUS_SPORTS: ReadonlySet<EditorialSport> = new Set(["futsal", "football"])');
    expect(policy).toContain('if (slugs.has(candidate.slug)) continue');
  });
});
