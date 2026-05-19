/**
 * Deferred deep-link stash — TTL + idempotent consume.
 */
import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import {
  stashDeepLink,
  peekDeepLink,
  consumeDeepLink,
  clearDeepLink,
} from "@/lib/deferred-deeplink";

describe("deferred deep link", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useRealTimers();
  });
  afterEach(() => vi.useRealTimers());

  it("stash + peek round-trips an invite intent", () => {
    stashDeepLink({ kind: "invite", token: "A7K9QX-V8M3K2", href: "/invite/A7K9QX-V8M3K2" });
    const got = peekDeepLink();
    expect(got).toMatchObject({ kind: "invite", href: "/invite/A7K9QX-V8M3K2" });
  });

  it("consume returns the intent then clears it", () => {
    stashDeepLink({ kind: "session", slug: "friday-futsal-kl", href: "/session/friday-futsal-kl" });
    expect(consumeDeepLink()).not.toBeNull();
    expect(peekDeepLink()).toBeNull();
  });

  it("expires after 30 minutes", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-19T10:00:00Z"));
    stashDeepLink({ kind: "generic", href: "/elite" });
    vi.setSystemTime(new Date("2026-05-19T10:31:00Z"));
    expect(peekDeepLink()).toBeNull();
  });

  it("clear is idempotent", () => {
    stashDeepLink({ kind: "generic", href: "/" });
    clearDeepLink();
    clearDeepLink();
    expect(peekDeepLink()).toBeNull();
  });
});
