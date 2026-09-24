/**
 * DEF-01 — onboarding redirect corruption.
 *
 * Production symptom: new authenticated users received a redirect containing
 * "[object Object]". Root cause: _tabs.tsx concatenated `location.search`,
 * which in TanStack Router is the PARSED search OBJECT (truthy even when
 * `{}`), so `pathname + location.search` always stringified to
 * "/<path>[object Object]" — and that corrupted-but-internal string PASSES
 * isSafeInternalPath, reaching the browser.
 *
 * Fix: buildInternalTarget accepts only the string forms (searchStr/hash)
 * and never coerces a non-string.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildInternalTarget, isSafeInternalPath } from "@/lib/redirect-allowlist";

describe("DEF-01 buildInternalTarget", () => {
  it("preserves a plain /profile target", () => {
    expect(buildInternalTarget("/profile", "", "")).toBe("/profile");
  });

  it("preserves query string from searchStr", () => {
    expect(buildInternalTarget("/sessions/abc", "?tab=chat", "")).toBe(
      "/sessions/abc?tab=chat",
    );
  });

  it("preserves hash", () => {
    expect(buildInternalTarget("/compete", "", "top")).toBe("/compete#top");
  });

  it("preserves query + hash together", () => {
    expect(buildInternalTarget("/sessions/abc", "?tab=chat", "rsvp")).toBe(
      "/sessions/abc?tab=chat#rsvp",
    );
  });

  it("empty search object shape leaves a clean path (the exact bug)", () => {
    // Old code: "/profile" + {} → "/profile[object Object]".
    const buggy = "/profile" + ({} as unknown as string);
    expect(buggy).toContain("[object Object]");
    expect(buildInternalTarget("/profile", {}, "")).toBe("/profile");
  });

  it("ignores a populated search object instead of stringifying it", () => {
    expect(buildInternalTarget("/chats", { tab: "dm" }, "")).toBe("/chats");
  });

  it("ignores non-string searchStr garbage without mangling the path", () => {
    expect(buildInternalTarget("/chats", "tab=dm", "")).toBe("/chats");
    expect(buildInternalTarget("/chats", 42, "")).toBe("/chats");
    expect(buildInternalTarget("/chats", null, "")).toBe("/chats");
  });

  it("falls back for a non-string pathname", () => {
    expect(buildInternalTarget({} as unknown as string, "", "")).toBe("/");
    expect(buildInternalTarget(undefined, "", "")).toBe("/");
  });

  it("rejects external URLs", () => {
    expect(buildInternalTarget("https://evil.example.com/x", "", "")).toBe("/");
    expect(buildInternalTarget("//evil.example.com/phish", "", "")).toBe("/");
  });

  it("rejects encoded external URLs without a leading slash", () => {
    expect(buildInternalTarget("https%3A%2F%2Fevil.example.com", "", "")).toBe("/");
    expect(buildInternalTarget("%2F%2Fevil.example.com", "", "")).toBe("/");
  });

  it("rejects hash smuggling whitespace/control chars via the final gate", () => {
    expect(buildInternalTarget("/a", "", "x y")).toBe("/");
    expect(buildInternalTarget("/a", "?b=c", "x\ny")).toBe("/");
  });

  it("leaves a normal returning-user route unchanged", () => {
    const target = buildInternalTarget("/chats", "?tab=dm", "");
    expect(target).toBe("/chats?tab=dm");
    expect(isSafeInternalPath(target)).toBe(true);
  });

  it("never emits [object Object] for a battery of junk inputs", () => {
    const junks: unknown[] = [{}, [], 42, null, undefined, true, { toString: 1 }];
    for (const j of junks) {
      expect(buildInternalTarget("/p", j, j)).not.toContain("[object Object]");
      expect(buildInternalTarget(j, j, j)).not.toContain("[object Object]");
    }
  });

  it("_tabs.tsx no longer stringifies the parsed search object", () => {
    const src = readFileSync(join(__dirname, "..", "routes", "_tabs.tsx"), "utf8");
    expect(src).toContain("buildInternalTarget");
    expect(src).not.toMatch(/location\.search \? location\.search/);
  });
});
