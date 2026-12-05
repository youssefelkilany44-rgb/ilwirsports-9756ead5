import { describe, expect, it, vi, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import React from "react";
import { readFileSync } from "node:fs";
import { buildSessionMetaDescription } from "@/lib/session-share-meta";
import { renderMd, withoutRepeatedArticleTitle } from "@/lib/article-markdown";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, params, ...rest }: any) => (
    <a href={typeof to === "string" && params?.slug ? to.replace("$slug", params.slug) : to} {...rest}>{children}</a>
  ),
}));

// HomeGettingStarted reads copy through useI18n; render it with the real English
// strings so the assertions below still check what an English visitor/crawler gets.
vi.mock("@/lib/i18n", async () => {
  const actual: any = await vi.importActual("@/lib/i18n");
  return { ...actual, useI18n: () => ({ t: (k: string, v?: any) => actual.translate("en", k, v) }) };
});

const { HomeGettingStarted } = await import("@/components/home/HomeGettingStarted");
afterEach(cleanup);

describe("R234 — public AdSense review content improvements", () => {
  it("uses distinct factual start dates for recurring public session metadata", () => {
    const shared = {
      sportName: "Futsal", venueName: "Seri Riana Residence",
      hostName: "YUSUF", description: "Join our friendly futsal game.",
    };
    const one = buildSessionMetaDescription({ ...shared, startAt: "2026-11-25T13:00:00Z" });
    const two = buildSessionMetaDescription({ ...shared, startAt: "2026-12-02T13:00:00Z" });
    expect(one).toContain("25 Nov 2026");
    expect(two).toContain("2 Dec 2026");
    expect(one).toContain("9:00");
    expect(one).not.toBe(two);
    expect(one.length).toBeLessThanOrEqual(160);
    expect(two.length).toBeLessThanOrEqual(160);
    expect(buildSessionMetaDescription(null)).not.toMatch(/undefined|NaN|Invalid Date/);
    expect(buildSessionMetaDescription({ sportName: "Badminton", startAt: "unparseable" })).not.toMatch(/Invalid Date|undefined/);
  });

  it("renders exactly one page H1 without removing the manual article's different leading heading", () => {
    const markdown = "# Hosting an 11v11 Social Football Match in Malaysia: The Practical Checklist\n\n## Before kickoff\n\nCheck availability.";
    const original = markdown;
    const body = withoutRepeatedArticleTitle(markdown, "11v11 Social Football: Complete Host Checklist for Malaysia");
    const html = renderMd(body, { documentHasTitleH1: true });
    expect(html).toContain("<h2>Hosting an 11v11");
    expect(html).toContain("<h3>Before kickoff</h3>");
    expect(html).not.toContain("<h1>");
    expect(markdown).toBe(original);
    expect(renderMd(markdown)).toContain("<h1>");
    expect(renderMd("## Already an H2", { documentHasTitleH1: true })).toContain("<h2>Already an H2</h2>");
    const route = readFileSync("src/routes/blog.$slug.tsx", "utf8");
    expect(route).toContain("{ documentHasTitleH1: true }");
  });

  it("publishes real guidance on both SSR fallback and hydrated anonymous home", () => {
    const src = readFileSync("src/routes/_tabs.index.tsx", "utf8");
    expect(src).toMatch(/function HomeSkeleton\(\)[\s\S]*?<HomeIntro \/>[\s\S]*?<HomeGettingStarted \/>/);
    expect(src).toContain("!isAuthenticated && <HomeGettingStarted />");
    const { container } = render(<HomeGettingStarted />);
    const text = container.textContent ?? "";
    expect(text.split(/\s+/).length).toBeGreaterThan(175);
    expect(screen.getByRole("heading", { name: /How to find and join a session/i, level: 2 })).toBeTruthy();
    expect(container.querySelector("h1")).toBeNull();
    for (const href of ["/discover", "/guidelines", "/blog/first-social-futsal-match-preparation-malaysia", "/blog/11v11-social-football-host-checklist-malaysia"]) {
      expect(container.querySelector(`a[href="${href}"]`), href).not.toBeNull();
    }
    expect(text).not.toMatch(/\b(#1|no\.\s*1|thousands of users|guaranteed acceptance)\b/i);
  });
});
