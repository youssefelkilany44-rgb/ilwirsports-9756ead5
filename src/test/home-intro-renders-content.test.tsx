import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import React from "react";

/**
 * MEASURED on the deployed site, 2026-09-07:
 *
 *   GET https://ilwirsports.app/  ->  200, 397 characters of visible text
 *
 * and those 397 characters are the tab bar and the footer. The homepage returns
 * <HomeSkeleton /> whenever the feed query has no data — which on the server is
 * always — and HomeSkeleton was grey rectangles. So the homepage of a site
 * under AdSense review, the page every crawler fetches first, and every link
 * preview, was blank.
 *
 * A source grep would not have caught this and will not catch it coming back:
 * the component existed, it rendered, it just had no words in it. So this test
 * RENDERS the thing and counts what a reader gets.
 */

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...props }: any) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    t: (key: string) =>
      key === "home.hero.title"
        ? "Your sports ecosystem for prayer-aware sessions, brotherhood, and venues."
        : key === "home.hero.subline"
          ? "Find futsal, badminton, padel and pickleball sessions near you, with prayer-aware scheduling, clubs you can actually join, and venues listed by the people who play there."
          : key,
  }),
}));

const { HomeIntro } = await import("@/components/home/HomeIntro");

/** Visible text, the way a crawler counts it. */
function visibleText(container: HTMLElement): string {
  return (container.textContent ?? "").replace(/\s+/g, " ").trim();
}

afterEach(cleanup);

describe("the homepage says what it is before its feed arrives", () => {
  it("renders real prose, not placeholder blocks", () => {
    const { container } = render(<HomeIntro />);
    const text = visibleText(container);
    // The whole page was 397 characters INCLUDING nav and footer. This one
    // section has to carry more than that on its own to be worth anything.
    expect(text.length).toBeGreaterThan(300);
    expect(text).toContain("prayer-aware");
    expect(text).toMatch(/futsal/i);
  });

  it("leads with a real heading a crawler can read", () => {
    render(<HomeIntro />);
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.textContent).toContain("prayer-aware");
  });

  it("links only to public routes that exist", () => {
    const { container } = render(<HomeIntro />);
    const hrefs = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual([
      "/discover",
      "/clubs",
      "/store",
      "/blog",
      // The trust row. A reviewer landing on / must reach these without
      // signing in; before Lane D they existed only behind /login and /play.
      "/about",
      "/contact",
      "/privacy",
      "/terms",
    ]);
    // NEGATIVE CONTROL: an intro that linked nowhere would still pass the text
    // assertions above.
    expect(hrefs.length).toBeGreaterThan(0);
  });

  it("claims no number it cannot prove", () => {
    // The failure mode on a marketing block is invented traction. Nothing here
    // may assert a member count, a session count or a rating.
    const { container } = render(<HomeIntro />);
    const text = visibleText(container);
    expect(text).not.toMatch(/\d[\d,]*\s*(members|players|sessions|clubs|users|reviews)/i);
    expect(text).not.toMatch(/\b(#1|no\.\s*1|best|fastest[- ]growing)\b/i);
  });
});

describe("the skeleton still announces itself to assistive tech", () => {
  it("keeps the live-region contract that the grey version had", async () => {
    const source = (await import("node:fs")).readFileSync("src/routes/_tabs.index.tsx", "utf8");
    const skeleton = source.slice(
      source.indexOf("function HomeSkeleton()"),
      source.indexOf("function HomeSkeleton()") + 1400,
    );
    expect(skeleton).toContain('role="status"');
    expect(skeleton).toContain('aria-busy="true"');
    expect(skeleton).toContain("<HomeIntro />");
    // The pulse must NOT wrap the real copy — animating text people are trying
    // to read is the wrong end of the trade.
    expect(skeleton.indexOf("<HomeIntro />")).toBeLessThan(skeleton.indexOf('className="animate-pulse"'));
  });
});
