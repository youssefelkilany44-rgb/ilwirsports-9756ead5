/**
 * Unit tests for last-app-path tracker.
 *
 * Covers:
 *  - blocking of /admin, /login, /auth routes
 *  - query-string preservation
 *  - localStorage fallback when sessionStorage is wiped
 *  - default "/" fallback when both stores are empty
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getLastAppPath, recordAppPath } from "@/lib/last-app-path";

const KEY = "ilwir.lastAppPath";

function clearStorage() {
  try {
    window.sessionStorage.clear();
  } catch {}
  try {
    window.localStorage.clear();
  } catch {}
}

describe("last-app-path", () => {
  beforeEach(clearStorage);
  afterEach(clearStorage);

  it("records a meaningful app path and preserves query string", () => {
    recordAppPath("/clubs?tab=trending&page=2");
    expect(window.sessionStorage.getItem(KEY)).toBe("/clubs?tab=trending&page=2");
    expect(getLastAppPath()).toBe("/clubs?tab=trending&page=2");
  });

  it("mirrors to localStorage so it survives a session wipe", () => {
    recordAppPath("/sessions?focus=42");
    expect(window.localStorage.getItem(KEY)).toBe("/sessions?focus=42");

    window.sessionStorage.clear();
    // Falls back to localStorage
    expect(getLastAppPath()).toBe("/sessions?focus=42");
  });

  it("never stores /admin routes (with or without query)", () => {
    recordAppPath("/profile?tab=stats");
    recordAppPath("/admin");
    recordAppPath("/admin/users?tab=2");
    recordAppPath("/admin/seo");
    expect(getLastAppPath()).toBe("/profile?tab=stats");
  });

  it("never stores auth surfaces", () => {
    recordAppPath("/clubs");
    recordAppPath("/login");
    recordAppPath("/auth/callback?code=xyz");
    recordAppPath("/oauth/google");
    expect(getLastAppPath()).toBe("/clubs");
  });

  it("rejects malformed paths (no leading slash)", () => {
    recordAppPath("clubs");
    recordAppPath("//evil.com");
    expect(window.sessionStorage.getItem(KEY)).toBeNull();
  });

  it("returns '/' when storage is empty", () => {
    expect(getLastAppPath()).toBe("/");
  });

  it("returns '/' when stored value is later poisoned to an admin path", () => {
    // Simulate corruption by writing directly
    window.sessionStorage.setItem(KEY, "/admin/users");
    window.localStorage.setItem(KEY, "/admin");
    expect(getLastAppPath()).toBe("/");
  });
});
