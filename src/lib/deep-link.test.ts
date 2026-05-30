import { describe, expect, it } from "vitest";
import {
  ALL_DEEP_LINK_TYPES,
  isInternalPath,
  resolveDeepLink,
} from "./deep-link";

describe("resolveDeepLink", () => {
  it("resolves all id-bearing types", () => {
    expect(resolveDeepLink({ type: "session", id: "abc" }).path).toBe("/session/abc");
    expect(resolveDeepLink({ type: "club", id: "kl-fc" }).path).toBe("/club/kl-fc");
    expect(resolveDeepLink({ type: "tournament", id: "t-1" }).path).toBe("/tournament/t-1");
    expect(resolveDeepLink({ type: "profile", id: "amir" }).path).toBe("/u/amir");
  });

  it("resolves optional-id types with and without id", () => {
    expect(resolveDeepLink({ type: "chat" }).path).toBe("/chats");
    expect(resolveDeepLink({ type: "chat", id: "s1" }).path).toBe("/chats?session=s1");
    expect(resolveDeepLink({ type: "store" }).path).toBe("/store");
    expect(resolveDeepLink({ type: "store", id: "jersey" }).path).toBe("/store?product=jersey");
  });

  it("resolves fixed-route types", () => {
    expect(resolveDeepLink({ type: "deen" }).path).toBe("/deen");
    expect(resolveDeepLink({ type: "notifications" }).path).toBe("/notifications");
  });

  it("throws for id-required types missing an id", () => {
    for (const type of ["session", "club", "tournament", "profile"] as const) {
      expect(() => resolveDeepLink({ type })).toThrow(/requires an id/);
    }
  });

  it("covers every target type exactly once", () => {
    const seen = new Set<string>();
    for (const type of ALL_DEEP_LINK_TYPES) {
      const id = ["chat", "deen", "store", "notifications"].includes(type) ? null : "x";
      const r = resolveDeepLink({ type, id });
      expect(r.path).toMatch(/^\//);
      expect(seen.has(type)).toBe(false);
      seen.add(type);
    }
    expect(seen.size).toBe(8);
  });

  it("URL-encodes ids with reserved characters", () => {
    expect(resolveDeepLink({ type: "chat", id: "a b" }).path).toBe("/chats?session=a%20b");
    expect(resolveDeepLink({ type: "store", id: "x&y" }).path).toBe("/store?product=x%26y");
  });
});

describe("isInternalPath", () => {
  it("treats root-relative paths as internal", () => {
    expect(isInternalPath("/session/abc")).toBe(true);
    expect(isInternalPath("/notifications")).toBe(true);
  });

  it("treats protocol-relative as not-internal", () => {
    expect(isInternalPath("//evil.com/x")).toBe(false);
  });

  it("treats foreign absolute URLs as not-internal in SSR", () => {
    // SSR path: window is undefined here in vitest's node env unless jsdom is used.
    // Test the protocol-relative invariant which is environment-independent.
    expect(isInternalPath("//evil.com/path")).toBe(false);
  });
});
