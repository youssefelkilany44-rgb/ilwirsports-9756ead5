import { describe, it, expect } from "vitest";
import { isSafeInternalPath, safeRedirectOr } from "@/lib/redirect-allowlist";

describe("isSafeInternalPath", () => {
  it("accepts plain internal paths", () => {
    expect(isSafeInternalPath("/")).toBe(true);
    expect(isSafeInternalPath("/onboarding")).toBe(true);
    expect(isSafeInternalPath("/sessions/abc?tab=chat")).toBe(true);
    expect(isSafeInternalPath("/a/b/c#frag")).toBe(true);
  });

  it("rejects protocol-relative URLs", () => {
    expect(isSafeInternalPath("//evil.com")).toBe(false);
    expect(isSafeInternalPath("//evil.com/path")).toBe(false);
  });

  it("rejects absolute URLs", () => {
    expect(isSafeInternalPath("http://evil.com")).toBe(false);
    expect(isSafeInternalPath("https://evil.com/x")).toBe(false);
    expect(isSafeInternalPath("javascript:alert(1)")).toBe(false);
    expect(isSafeInternalPath("data:text/html,foo")).toBe(false);
  });

  it("rejects backslash smuggling", () => {
    expect(isSafeInternalPath("/\\evil.com")).toBe(false);
    expect(isSafeInternalPath("/foo\\bar")).toBe(false);
  });

  it("rejects whitespace and control characters", () => {
    expect(isSafeInternalPath("/foo bar")).toBe(false);
    expect(isSafeInternalPath("/foo\nbar")).toBe(false);
    expect(isSafeInternalPath("/foo\rbar")).toBe(false);
    expect(isSafeInternalPath("/foo\tbar")).toBe(false);
    expect(isSafeInternalPath("/foo\u0000bar")).toBe(false);
  });

  it("rejects paths not starting with /", () => {
    expect(isSafeInternalPath("onboarding")).toBe(false);
    expect(isSafeInternalPath("")).toBe(false);
    expect(isSafeInternalPath("about:blank")).toBe(false);
  });

  it("rejects non-strings and oversize input", () => {
    expect(isSafeInternalPath(undefined)).toBe(false);
    expect(isSafeInternalPath(null)).toBe(false);
    expect(isSafeInternalPath(42 as unknown)).toBe(false);
    expect(isSafeInternalPath("/" + "a".repeat(600))).toBe(false);
  });

  it("safeRedirectOr falls back when unsafe", () => {
    expect(safeRedirectOr("//evil.com")).toBe("/");
    expect(safeRedirectOr("/dash", "/home")).toBe("/dash");
    expect(safeRedirectOr(undefined, "/home")).toBe("/home");
  });
});
