import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildSeoArticleHead } from "@/lib/seo-article-meta";
import { STATIC_BLOG_ENTRIES } from "@/lib/sitemap-shared";
import { projectInboxRecords } from "@/lib/chat-inbox-projection";
import type { ChatInboxRecord } from "@/lib/chat-inbox-pages";

/**
 * Guards for the 8 new AdSense guides + the author byline (E-E-A-T).
 * Each guide must exist as a real route, be registered in the blog index and
 * the sitemap, and carry the named-author signal in both the visible byline
 * and the Article JSON-LD.
 */

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

const NEW_SLUGS = [
  "subang-futsal-playbook",
  "kl-padel-court-guide",
  "pj-badminton-hall-reviews",
  "sunway-pickleball-scene",
  "bangsar-running-routes",
  "halal-sports-nutrition-malaysia",
  "match-day-prayer-scheduling",
  "futsal-tactics-5-a-side-guide",
];

describe("new blog guide route files", () => {
  for (const slug of NEW_SLUGS) {
    const src = read(`src/routes/blog.${slug}.tsx`);

    it(`${slug}: routes to /blog/${slug} and renders BlogPost`, () => {
      expect(src).toContain(`createFileRoute("/blog/${slug}")`);
      expect(src).toContain("<BlogPost");
    });

    it(`${slug}: carries the named-author byline + publish date`, () => {
      expect(src).toContain('author={{ name: "Yusuf Hatem", role: "Founder, ILWIR Sports", profileSlug: "yusuf-hatem" }}');
      expect(src).toContain("datePublished={PUBLISHED}");
    });

    it(`${slug}: passes author into the SEO head for Person JSON-LD`, () => {
      expect(src).toContain('author: { name: "Yusuf Hatem", role: "Founder, ILWIR Sports" }');
    });
  }
});

describe("blog index + sitemap registration", () => {
  const index = read("src/routes/blog.index.tsx");

  for (const slug of NEW_SLUGS) {
    it(`${slug} is listed on the blog index`, () => {
      expect(index).toContain(`slug: "${slug}"`);
    });
    // 2026-12-15: Packet 2G's noindex was lifted for all 16 guides (owner
    // decision, via Main) after a duplication check against the 50 live CMS
    // articles, and sitemap-blog.xml now derives from STATIC_GUIDES filtered by
    // isLegacyNoindexed. The rule that survives is "a sitemap never submits a
    // noindex URL": the filter, not a hand-kept list, enforces it.
    it(`${slug} is listed in the blog sitemap and serves no noindex`, () => {
      expect(STATIC_BLOG_ENTRIES.map((e) => e.path)).toContain(`/blog/${slug}`);
      const head = buildSeoArticleHead({
        path: `/blog/${slug}`,
        title: "T",
        description: "D",
        datePublished: "2026-05-20",
        keywords: "K",
      });
      expect(head.meta.some((m: { name?: string }) => m.name === "robots")).toBe(false);
    });
  }
});

describe("BlogPost byline component", () => {
  const src = read("src/components/seo/BlogPost.tsx");

  it("renders 'Written by {name}' with a verified check when author is set", () => {
    expect(src).toContain("Written by");
    expect(src).toContain("author.name");
    expect(src).toContain("author.profileSlug");
    expect(src).toContain("BadgeCheck");
  });

  it("keeps author/date optional so the original 8 posts still compile", () => {
    expect(src).toContain("author?: { name: string; role: string");
    expect(src).toContain("datePublished?: string");
  });
});

describe("seo-article-meta named-author (E-E-A-T)", () => {
  it("emits a Person author with jobTitle + worksFor when author is provided", () => {
    const out = buildSeoArticleHead({
      path: "/blog/example",
      title: "Example",
      description: "x",
      datePublished: "2026-08-24",
      keywords: "x",
      author: { name: "Yusuf Hatem", role: "Founder, ILWIR Sports" },
    });
    const ld = JSON.parse(out.scripts[0].children);
    const article = ld["@graph"].find((g: any) => g["@type"] === "Article");
    expect(article.author["@type"]).toBe("Person");
    expect(article.author.name).toBe("Yusuf Hatem");
    expect(article.author.jobTitle).toBe("Founder, ILWIR Sports");
    expect(article.author.worksFor["@type"]).toBe("Organization");
    // article:author meta should carry the person, not the brand
    const metaAuthor = out.meta.find((m: any) => m.property === "article:author");
    expect(metaAuthor?.content).toBe("Yusuf Hatem");
  });

  it("falls back to the Organization author when no author is given", () => {
    const out = buildSeoArticleHead({
      path: "/blog/example",
      title: "Example",
      description: "x",
      datePublished: "2026-08-24",
      keywords: "x",
    });
    const ld = JSON.parse(out.scripts[0].children);
    const article = ld["@graph"].find((g: any) => g["@type"] === "Article");
    expect(article.author["@type"]).toBe("Organization");
  });
});

describe("match-day countdown pill (chats)", () => {
  const src = read("src/routes/_tabs.chats.tsx");

  it("derives the pill from the already-fetched start_at, not a new field", () => {
    // Disposition (022 chat inbox move): the row is now built by
    // projectInboxRecords in src/lib/chat-inbox-projection.ts; the chats route
    // only reads row.startAtMs. start_at must reach the row as startAtMs.
    const projection = read("src/lib/chat-inbox-projection.ts");
    expect(src).toContain("row.startAtMs");
    expect(projection).toContain("startAtMs: start ? start.getTime() : null");
  });

  it("the projected row carries kickoff epoch ms from start_at, and null without one", () => {
    const kickoff = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
    const session = (start_at: string | null) =>
      ({
        kind: "session",
        ref_id: "fixture-cd",
        is_host: false,
        session: { id: "fixture-cd", title: "Countdown", host_id: "other", status: "scheduled", start_at },
      }) as unknown as ChatInboxRecord;
    const [withStart] = projectInboxRecords([session(kickoff)], "actor");
    expect(withStart).toMatchObject({ kind: "session", lifecycle: "upcoming", startAtMs: Date.parse(kickoff) });
    // Negative control: no start_at means no pill input at all.
    const [noStart] = projectInboxRecords([session(null)], "actor");
    expect(noStart.startAtMs).toBeNull();
  });

  it("only shows on upcoming sessions and disappears at kickoff", () => {
    expect(src).toContain('lc === "upcoming" && row.startAtMs');
    expect(src).toContain("if (diff <= 0) return null");
  });
});

describe("blog routing: articles must not nest under a parentless /blog layout", () => {
  const tree = readFileSync(join(process.cwd(), "src/routeTree.gen.ts"), "utf8");

  it("the blog index is a leaf route (blog.index.tsx), not a layout parent", () => {
    // REGRESSION: when the index lived at blog.tsx it became the PARENT of every
    // article route. It renders no <Outlet/>, so each article resolved its head()
    // but rendered the index body — every /blog/* URL served the index content.
    expect(tree).not.toContain("BlogRouteWithChildren");
  });

  it("every article route attaches to the root, not to a /blog parent", () => {
    for (const slug of [...NEW_SLUGS, "padel-subang-where-to-play"]) {
      const marker = `path: '/blog/${slug}'`;
      const at = tree.indexOf(marker);
      expect(at, `${slug} missing from route tree`).toBeGreaterThan(-1);
      const after = tree.slice(at, at + 200);
      expect(after, `${slug} must parent to root`).toContain("getParentRoute: () => rootRouteImport");
    }
  });
});
