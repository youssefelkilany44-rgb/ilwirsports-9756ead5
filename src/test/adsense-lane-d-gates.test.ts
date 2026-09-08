import { describe, it, expect } from "vitest";
import { HomeIntro } from "@/components/home/HomeIntro";
import { readFileSync, existsSync } from "node:fs";
import { STATIC_PAGE_ENTRIES, STATIC_BLOG_ENTRIES } from "@/lib/sitemap-shared";
import { isSubstantialClub } from "@/lib/seo-public.functions";

/**
 * LANE D (AdSense approval readiness) gates, 2026-09-07.
 *
 * Style follows src/test/adsense-content-readiness.test.ts: read the source,
 * assert the property. Every assertion here is a regression lock on a defect
 * actually found and fixed on this lane — not a speculative property.
 */

const read = (p: string) => readFileSync(p, "utf8");

/** Map a sitemap-pages path to the route file that renders it. */
function routeFileFor(path: string): string {
  if (path === "/") return "src/routes/_tabs.index.tsx";
  if (path === "/play") return "src/routes/play.tsx";
  if (path === "/store") return "src/routes/_tabs.store.tsx";
  const slug = path.slice(1);
  const direct = `src/routes/${slug}.tsx`;
  if (existsSync(direct)) return direct;
  // Tab-nested routes, e.g. /sessions -> src/routes/_tabs.sessions.tsx
  return `src/routes/_tabs.${slug}.tsx`;
}

describe("every static sitemap URL resolves to a route file", () => {
  for (const e of STATIC_PAGE_ENTRIES) {
    it(`${e.path} has a route file`, () => {
      expect(existsSync(routeFileFor(e.path))).toBe(true);
    });
  }

  it("every static blog URL has a dedicated route file (no silent dynamic fallback)", () => {
    // /blog/$slug renders CMS rows; a static slug with no file would still
    // 200 via the dynamic route but with different (possibly thinner) content
    // than the sitemap promises. All 16 static posts keep their files.
    for (const e of STATIC_BLOG_ENTRIES) {
      if (e.path === "/blog") continue;
      const slug = e.path.replace("/blog/", "");
      expect(existsSync(`src/routes/blog.${slug}.tsx`)).toBe(true);
    }
  });
});

describe("the sitemap index advertises every sitemap the app serves", () => {
  it("no routable child sitemap is orphaned except the documented one", () => {
    const index = read("src/routes/sitemap[.]xml.ts");
    // sitemap-uk.xml is a parked UK-expansion stub: empty urlset, X-Robots-Tag
    // noindex, NOT in the index. scripts/check-uk-sitemap.mjs still expects the
    // finished 180-URL version. If the UK matrix ships, delete this allowlist
    // entry and list the child in the index.
    const ORPHAN_ALLOWLIST = ["sitemap-uk.xml"];
    const served = [
      "sitemap-pages.xml",
      "sitemap-clubs.xml",
      "sitemap-sessions.xml",
      "sitemap-blog.xml",
      "sitemap-articles.xml",
      "sitemap-sports.xml",
      "sitemap-products.xml",
      "sitemap-venues.xml",
    ];
    for (const child of served) {
      expect(index).toContain(child);
    }
    expect(ORPHAN_ALLOWLIST).toEqual(["sitemap-uk.xml"]);
    expect(index).not.toContain("sitemap-uk.xml");
    expect(existsSync("src/routes/sitemap-uk[.]xml.ts")).toBe(true);
  });

  it("sitemap-articles.xml is advertised only when a published article exists", () => {
    // Found 2026-09-08: the index advertised sitemap-articles.xml while it
    // submitted zero URLs — a blocking AdSense finding. The route file stays
    // (unadvertised empty urlset, like the sitemap-uk stub); the INDEX must
    // gate it on a published-row count, fail closed on DB error, and never
    // fabricate articles to fill the section.
    const index = read("src/routes/sitemap[.]xml.ts");
    expect(index).toContain("ARTICLES_CHILD");
    expect(index).toContain('.eq("status", "published")');
    expect(index).toMatch(/publishedArticleCount\(\)\) > 0/);
    expect(index).toContain("Fail closed");
  });
});

describe("the canonical club page de-indexes thin clubs like its locale twin", () => {
  it("club.$clubId head gates on isSubstantialClub and emits noindex,follow", () => {
    // Found 2026-09-07: /$locale/club/$slug noindexed thin clubs but the
    // canonical /club/$clubId never did — a thin public club stayed indexable
    // at its canonical URL while excluded from sitemap-clubs.xml (FR-006).
    const route = read("src/routes/club.$clubId.tsx");
    expect(route).toContain("isSubstantialClub");
    expect(route).toContain("noindex,follow");
  });

  it("the shared gate counts sessions and tournaments, not just members", () => {
    // The sitemap's filter (members > 0 OR description) is deliberately
    // narrower than the page gate, so sitemap inclusion always implies page
    // indexability — under-submission, never a sitemap/noindex contradiction.
    expect(isSubstantialClub({})).toBe(false);
    expect(isSubstantialClub({ member_count: 0, sessionsCount: 0, tournamentsCount: 0 })).toBe(
      false,
    );
    expect(isSubstantialClub({ member_count: 0, sessionsCount: 3, tournamentsCount: 0 })).toBe(
      true,
    );
    expect(isSubstantialClub({ member_count: 2 })).toBe(true);
  });
});

describe("indexable hubs carry a self-referencing canonical", () => {
  it("/compete canonicalises to itself", () => {
    const route = read("src/routes/compete.tsx");
    expect(route).toContain('rel: "canonical", href: "https://ilwirsports.app/compete"');
  });

  it("/tournaments canonicalises to itself", () => {
    const route = read("src/routes/tournaments.index.tsx");
    expect(route).toContain('rel: "canonical", href: "https://ilwirsports.app/tournaments"');
  });
});

describe("trust pages are one tap from the homepage", () => {
  it("HomeIntro links About, Contact, Privacy and Terms", () => {
    // Found 2026-09-07: the trust pages were linked only from /login and
    // /play. A reviewer landing on / must reach them without signing in.
    //
    // Matches either form. Two of the four had to become plain anchors:
    // about.tsx and contact.tsx are declared `createFileRoute("/about" as
    // never)`, so their search type is `never` and a typed <Link> cannot
    // satisfy it. A crawler follows the href identically either way.
    //
    // The RENDERED hrefs are asserted in home-intro-renders-content.test.tsx,
    // which has the router context this file does not. This is the cheap
    // regression lock; that one is the proof.
    const intro = read("src/components/home/HomeIntro.tsx")
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, " ");
    for (const path of ["/about", "/contact", "/privacy", "/terms"]) {
      expect(intro, path).toMatch(
        new RegExp(`(to|href)="${path}"`),
      );
    }
  });
});

describe("no unprovable marketing claims on indexable surfaces", () => {
  it("no '#1' superlative in homepage, play, or landing titles", () => {
    // "Malaysia's #1 ..." is unverifiable and exactly what a reviewer flags.
    // The negative lookahead excludes hex colours such as #1877F2.
    const CLAIM = /#1(?![0-9a-fA-F])/;
    for (const f of ["src/routes/_tabs.index.tsx", "src/routes/play.tsx"]) {
      expect(read(f)).not.toMatch(CLAIM);
    }
    expect(read("src/routes/sports-app-malaysia.tsx")).not.toMatch(CLAIM);
  });

  it("no invented audience size on /play", () => {
    expect(read("src/routes/play.tsx")).not.toMatch(/1000\+/);
  });
});

describe("blog posts name no third-party venues and invent no stats", () => {
  // Fixed 2026-09-07: five posts ranked named venues (Powerleague, KGPA,
  // Padel Nation, KL Lionesses, ...) with specific prices and schedules that
  // were never verified. Area-level guidance (Bangsar, Subang) is fine;
  // business names, prices-as-fact and fabricated schedules are not.
  const VENUE_DENYLIST =
    /Powerleague|Pickle Social|KLFA|KGPA|Setia Alam|Padel Nation|RAKET|Reserve Padel|Padel Junkies|Padel Society|Lioness|Queens FC|Pacers KL|BWF-grade|FIFA-spec|former state player|twelve courts|Three venues|busiest padel|gold standard for indoor|thousands of hosted|no-shows in half|5x more|from 5 to 500|live court availability across all|1000\+ Muslim/;
  const POSTS = [
    "best-futsal-courts-kuala-lumpur",
    "badminton-petaling-jaya-courts",
    "padel-subang-where-to-play",
    "padel-malaysia-2026-guide",
    "women-sports-malaysia",
    "kl-padel-court-guide",
    "subang-futsal-playbook",
    "sunway-pickleball-scene",
    "pj-badminton-hall-reviews",
    "sports-community-malaysia",
    "how-to-host-your-first-sports-session",
  ];

  for (const slug of POSTS) {
    it(`${slug} carries no invented venue/scale claims`, () => {
      expect(read(`src/routes/blog.${slug}.tsx`)).not.toMatch(VENUE_DENYLIST);
    });
  }

  it("post titles promise guides, not rankings that do not exist", () => {
    for (const slug of ["kl-padel-court-guide", "pj-badminton-hall-reviews", "subang-futsal-playbook"]) {
      const src = read(`src/routes/blog.${slug}.tsx`);
      expect(src).not.toMatch(/Rankings|Ranked by|Top 5 Futsal Arenas/);
    }
  });

  it("/blog index excerpts name no venues and match the retitled posts", () => {
    const index = read("src/routes/blog.index.tsx");
    expect(index).not.toMatch(VENUE_DENYLIST);
    expect(index).toContain("KL Futsal Courts: How to Pick a Good One (2026)");
    expect(index).toContain("Badminton Courts in PJ: How to Pick a Good Hall (2026)");
    expect(index).toContain("Where to Play Padel in Kuala Lumpur: 2026 Guide");
  });
});
