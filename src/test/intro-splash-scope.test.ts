/**
 * The cinematic is for arriving at the app, not for arriving at a document.
 * A visitor who clicked an article in Google results should get the article.
 *
 * Spec 015 FR-I01 replaced the old "content landing prefixes" allow-list with a
 * deny-everything-except-root rule: the splash plays only at the app root, in
 * installed (standalone) display mode, on the first launch of that install.
 * This file keeps the original intent's cases and asserts them against the new
 * rule; `015-splash-scope.test.ts` covers the rest of T080.
 */
import { describe, expect, it } from "vitest";
import { shouldPlayIntroSplash, type IntroSplashEnv } from "@/lib/intro-splash-scope";

const INSTALLED_FIRST_LAUNCH: IntroSplashEnv = { standalone: true, alreadyPlayed: false };

describe("shouldPlayIntroSplash — the app root only", () => {
  it("plays at the app root on an installed first launch", () => {
    expect(shouldPlayIntroSplash("/", INSTALLED_FIRST_LAUNCH)).toBe(true);
  });

  it("never plays on article and detail pages reached from search", () => {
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
      expect(shouldPlayIntroSplash(path, INSTALLED_FIRST_LAUNCH), path).toBe(false);
    }
  });

  it("never plays on the app's own tabs or the store", () => {
    for (const path of ["/sessions", "/compete", "/store", "/login", "/profile", "/chats"]) {
      expect(shouldPlayIntroSplash(path, INSTALLED_FIRST_LAUNCH), path).toBe(false);
    }
  });

  it("never plays on an index page either — the rule is root-only now", () => {
    // The old allow-list kept the cinematic on /blog and /venues because they
    // are browse surfaces. FR-I01 is stricter: only the root plays.
    expect(shouldPlayIntroSplash("/blog", INSTALLED_FIRST_LAUNCH)).toBe(false);
    expect(shouldPlayIntroSplash("/venues", INSTALLED_FIRST_LAUNCH)).toBe(false);
    expect(shouldPlayIntroSplash("/clubs", INSTALLED_FIRST_LAUNCH)).toBe(false);
  });

  it("applies to the locale-prefixed copies of the same pages", () => {
    expect(shouldPlayIntroSplash("/en-my", INSTALLED_FIRST_LAUNCH)).toBe(true);
    expect(shouldPlayIntroSplash("/ms-my/", INSTALLED_FIRST_LAUNCH)).toBe(true);
    expect(shouldPlayIntroSplash("/en-my/club/kuala-lumpur-football-club", INSTALLED_FIRST_LAUNCH)).toBe(false);
    expect(shouldPlayIntroSplash("/ms-my/blog/padel-malaysia-2026-guide", INSTALLED_FIRST_LAUNCH)).toBe(false);
    expect(shouldPlayIntroSplash("/en-my/store", INSTALLED_FIRST_LAUNCH)).toBe(false);
  });

  it("never plays in a browser tab (not installed)", () => {
    expect(shouldPlayIntroSplash("/", { standalone: false, alreadyPlayed: false })).toBe(false);
  });

  it("never plays twice on the same install", () => {
    expect(shouldPlayIntroSplash("/", { standalone: true, alreadyPlayed: true })).toBe(false);
  });

  it("normalises a locale-only path to the root, and never throws on odd input", () => {
    // Stripping the locale from "/en-my" leaves "", which the resolver treats as
    // the root — that is why the fallback exists, so the same fallback covers a
    // genuinely empty pathname. Neither is reachable from a real navigation
    // (window.location.pathname is never ""), but the resolver must not throw.
    expect(shouldPlayIntroSplash("", INSTALLED_FIRST_LAUNCH)).toBe(true);
    expect(shouldPlayIntroSplash("/en-my", INSTALLED_FIRST_LAUNCH)).toBe(true);
    expect(shouldPlayIntroSplash("/", { standalone: false, alreadyPlayed: true })).toBe(false);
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
    expect(src).toContain("shouldPlayIntroSplash(window.location.pathname");
    // It must still mark the session as shown, or the cinematic would ambush
    // the visitor on their next in-app navigation instead.
    const guard = src.slice(src.indexOf("!shouldPlayIntroSplash(window.location"));
    expect(guard.slice(0, 200)).toContain("sessionStorage.setItem(SESSION_KEY");
  });
});
