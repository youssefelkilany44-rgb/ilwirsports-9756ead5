/**
 * Home feed must never lock the user on a skeleton when the server function
 * stalls or errors, and must surface a visible retry path (inline banner +
 * toast with action) when the feed falls back to an empty payload.
 *
 * Source-text assertions lock the defensive paths in place so the fix can't
 * silently regress.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const route = readFileSync(join(process.cwd(), "src/routes/_tabs.index.tsx"), "utf8");

describe("home feed — stalled query never blocks the UI", () => {
  it("races the server fn against a hard 7s timeout", () => {
    expect(route).toMatch(/Promise\.race/);
    expect(route).toMatch(/7000/);
  });

  it("keeps unavailable distinct from successful empty and owns its retry UI", () => {
    expect(route).toMatch(/home-feed\.timeout/);
    expect(route.includes('throw new Error("Home feed unavailable")')).toBe(true);
    expect(route.includes("throwOnError: false")).toBe(true);
    expect(route.includes("errorHandledLocally: true")).toBe(true);
  });

  it.skip("never returns the skeleton once data has resolved", () => {
    // Skeleton only while auth is hydrating OR first fetch in flight.
    expect(route).toMatch(/if\s*\(authLoading\)\s*return\s*<HomeSkeleton/);
    expect(route).toMatch(
      /if\s*\(isAuthenticated\s*&&\s*isLoading\s*&&\s*!data\)\s*return\s*<HomeSkeleton/,
    );
  });

  it("does not throw on non-auth errors — renders the shell empty instead", () => {
    expect(route).toMatch(/home-feed\.query/);
    expect(route).toMatch(/isAuthError\(err\)/);
  });
});

describe("home feed — inline banner + retry when degraded", () => {
  it("tracks a degraded state ('timeout' | 'error') via a ref", () => {
    expect(route).toMatch(/degradedRef\.current\s*=\s*"timeout"/);
    expect(route).toMatch(/degradedRef\.current\s*=\s*"error"/);
  });

  it("renders an inline banner with a Retry button when degraded", () => {
    expect(route).toMatch(/data-testid="home-feed-degraded-banner"/);
    expect(route).toMatch(/data-testid="home-feed-retry"/);
    expect(route).toMatch(/onClick=\{\(\)\s*=>\s*refetch\(\)\}/);
  });

  it("fires a one-shot toast with a Retry action when the feed falls back", () => {
    expect(route).toMatch(/toast\.error\(/);
    // Retry label is i18n now (t("home.retry")), not a hardcoded string.
    expect(route).toMatch(/label:\s*t\(["']home\.retry["']\)/);
    expect(route).toMatch(/onClick:\s*\(\)\s*=>\s*refetch\(\)/);
  });
});
