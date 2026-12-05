import { describe, expect, it, vi, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import React from "react";
import { readFileSync } from "node:fs";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, params, ...rest }: any) => (
    <a href={typeof to === "string" && params?.slug ? to.replace("$slug", params.slug) : to} {...rest}>{children}</a>
  ),
}));

const { toRecentArticleItem } = await import("@/lib/recent-articles.functions");
const { LatestGuidesRail } = await import("@/components/seo/LatestGuidesRail");
afterEach(cleanup);

describe("recent-articles rail — item mapping", () => {
  it("maps a raw row and drops rows without slug or title", () => {
    expect(
      toRecentArticleItem({
        slug: "padel-malaysia-2026-guide",
        title: "Padel in Malaysia",
        excerpt: "A guide.",
        sport_slug: "padel",
        published_at: "2026-12-01T00:00:00Z",
      }),
    ).toEqual({
      slug: "padel-malaysia-2026-guide",
      title: "Padel in Malaysia",
      excerpt: "A guide.",
      sport_slug: "padel",
      published_at: "2026-12-01T00:00:00Z",
    });
    expect(toRecentArticleItem({ slug: "", title: "x" })).toBeNull();
    expect(toRecentArticleItem({ slug: "x", title: " " })).toBeNull();
    expect(toRecentArticleItem({ slug: "x", title: "t", excerpt: 42 })).toMatchObject({
      excerpt: null,
      sport_slug: null,
      published_at: null,
    });
  });
});

describe("LatestGuidesRail", () => {
  const items = [
    { slug: "guide-one", title: "Guide One", excerpt: "First.", sport_slug: "futsal", published_at: null },
    { slug: "guide-two", title: "Guide Two", excerpt: null, sport_slug: "padel", published_at: null },
  ];

  it("renders crawlable /blog anchors for every item", () => {
    const { container } = render(<LatestGuidesRail items={items} eyebrow="Latest guides" title="Fresh reads" />);
    const hrefs = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["/blog/guide-one", "/blog/guide-two"]);
    expect(container.textContent).toContain("Guide One");
    expect(container.textContent).toContain("Fresh reads");
  });

  it("renders nothing when there are no items", () => {
    const { container } = render(<LatestGuidesRail items={[]} eyebrow="Latest guides" title="Fresh reads" />);
    expect(container.innerHTML).toBe("");
  });
});

describe("latest-guides wiring (source)", () => {
  it("both hub routes load cross-sport guides and render the rail", () => {
    for (const file of ["src/routes/sports.$sport.tsx", "src/routes/sports.$sport.$city.tsx"]) {
      const src = readFileSync(file, "utf8");
      expect(src, file).toContain("getRecentPublishedArticles");
      expect(src, file).toContain("excludeSport: params.sport");
      expect(src, file).toContain("<LatestGuidesRail");
    }
  });

  it("the homepage loads latest guides in its loader and renders the rail signed-out", () => {
    const src = readFileSync("src/routes/_tabs.index.tsx", "utf8");
    expect(src).toContain('getRecentPublishedArticles({ data: { limit: 6 } })');
    expect(src).toContain("{!isAuthenticated && <HomeGettingStarted />}");
    expect(src).toContain("<LatestGuidesRail");
  });
});
