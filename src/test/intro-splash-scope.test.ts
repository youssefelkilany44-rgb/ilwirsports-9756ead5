/**
 * The cinematic is for arriving at the app, not for arriving at a document.
 * A visitor who clicked an article in Google results should get the article.
 */
import { describe, expect, it } from "vitest";
import { isContentLandingPath } from "@/lib/intro-splash-scope";

describe("isContentLandingPath", () => {
  it("skips the cinematic on article and detail pages reached from search", () => {
    for (const path of [
      "/blog/kl-padel-court-guide",
      "/blog/best-futsal-courts-kuala-lumpur",
      "/session/seri-riana-residence-futsal-10-00pm-to-11-00pm",
      "/club/kuala-lumpur-football-club",
      "/venues/stadium-mbpj-kelana-jaya",
      "/tournament/abc-123",
      "/sports/padel/my/kuala-lumpur",
      "/country/my",
    ]) {
      expect(isContentLandingPath(path), path).toBe(true);
    }
  });

  it("keeps the cinematic for arriving at the app itself", () => {
    for (const path of ["/", "/sessions", "/compete", "/store", "/login", "/profile", "/chats"]) {
      expect(isContentLandingPath(path), path).toBe(false);
    }
  });

  it("treats an index page as a browse surface, not a search destination", () => {
    // /blog is the app's own listing; /blog/<slug> is where search points.
    expect(isContentLandingPath("/blog")).toBe(false);
    expect(isContentLandingPath("/venues")).toBe(false);
    expect(isContentLandingPath("/clubs")).toBe(false);
  });

  it("does not mistake a lookalike prefix for a content path", () => {
    // /clubs/<id> is the in-app club surface; /club/<slug> is the SEO page.
    expect(isContentLandingPath("/clubs/abc")).toBe(false);
    expect(isContentLandingPath("/sessions/abc")).toBe(false);
  });

  it("applies to the locale-prefixed copies of the same pages", () => {
    expect(isContentLandingPath("/en-my/club/kuala-lumpur-football-club")).toBe(true);
    expect(isContentLandingPath("/ms-my/blog/padel-malaysia-2026-guide")).toBe(true);
    expect(isContentLandingPath("/en-my/store")).toBe(false);
  });

  it("handles the root and odd input without throwing", () => {
    expect(isContentLandingPath("/")).toBe(false);
    expect(isContentLandingPath("")).toBe(false);
  });
});

describe("IntroSplash wiring", () => {
  it("consults the scope before starting the sequence", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const src = readFileSync(
      resolve(process.cwd(), "src/components/intro/IntroSplash.tsx"),
      "utf8",
    );
    expect(src).toContain("isContentLandingPath(window.location.pathname)");
    // It must still mark the session as shown, or the cinematic would ambush
    // the visitor on their next in-app navigation instead.
    const guard = src.slice(src.indexOf("isContentLandingPath(window.location"));
    expect(guard.slice(0, 200)).toContain("sessionStorage.setItem(SESSION_KEY");
  });
});
