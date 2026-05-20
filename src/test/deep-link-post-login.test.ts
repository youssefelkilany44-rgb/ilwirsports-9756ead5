/**
 * Regression: session / invite / club deep links must restore correctly
 * after login WITHOUT a hard reload race that froze the app in production.
 *
 * Specifically:
 *  - `/login` and `/forgot-password` handle restore via their own `?redirect=`
 *    soft-navigation. `replayDeferredDeepLink` MUST NOT call
 *    `window.location.assign` in those cases (that's the freeze).
 *  - `/auth/*` callbacks have no in-flight app state — they MUST replay via
 *    a hard `window.location.assign` to the stashed href.
 *  - Consume is idempotent (the stash is cleared on first replay).
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  stashDeepLink,
  peekDeepLink,
  type DeepLinkIntent,
} from "@/lib/deferred-deeplink";
import { replayDeferredDeepLink } from "@/lib/auth";

const ORIGIN = "https://app.test";

function setLocation(pathname: string, search = "") {
  // jsdom forbids assigning to window.location; replace the descriptor.
  const url = new URL(pathname + search, ORIGIN);
  Object.defineProperty(window, "location", {
    configurable: true,
    writable: true,
    value: {
      ...window.location,
      assign: vi.fn(),
      pathname: url.pathname,
      search: url.search,
      href: url.href,
      origin: ORIGIN,
    },
  });
}

describe("post-login deep-link replay (no freeze, no hard-reload race)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it.each<[string, DeepLinkIntent]>([
    ["session", { kind: "session", slug: "friday-futsal-kl", href: "/session/friday-futsal-kl" }],
    ["invite", { kind: "invite", token: "A7K9QX-V8M3K2", href: "/invite/A7K9QX-V8M3K2" }],
    ["club", { kind: "club", slug: "kl-united", href: "/clubs/kl-united" }],
  ])("replays a stashed %s deep link from /auth/callback via hard nav", (_, intent) => {
    stashDeepLink(intent);
    setLocation("/auth/callback");

    const result = replayDeferredDeepLink();

    expect(result).toBe("replayed");
    expect((window.location.assign as ReturnType<typeof vi.fn>)).toHaveBeenCalledWith(intent.href);
    // Stash was consumed — second call is a no-op so we don't re-navigate.
    expect(peekDeepLink()).toBeNull();
    const second = replayDeferredDeepLink();
    expect(second).toBe("skipped-no-intent");
  });

  it.each(["/login", "/forgot-password", "/reset-password", "/sessions", "/"])(
    "DOES NOT hard-reload from %s — that's the freeze; login.tsx handles ?redirect= soft-nav",
    (path) => {
      stashDeepLink({ kind: "session", slug: "x", href: "/session/x" });
      setLocation(path);

      const result = replayDeferredDeepLink();

      expect(result).toBe("skipped-non-auth-page");
      expect((window.location.assign as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();
      // Intent stays parked so login.tsx (or the next /auth/* hop) can still
      // consume it via its own redirect param.
      expect(peekDeepLink()).not.toBeNull();
    },
  );

  it("does not redirect if we're already at the stashed href", () => {
    stashDeepLink({ kind: "invite", token: "T", href: "/auth/callback?next=x" });
    setLocation("/auth/callback", "?next=x");

    expect(replayDeferredDeepLink()).toBe("skipped-same-href");
    expect((window.location.assign as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();
  });

  /**
   * After the deep link replay completes and the user lands on a tab screen,
   * tapping a bottom-nav tab (e.g. /clubs, /sessions, /chats) must NEVER
   * trigger another `window.location.assign`. The stash was consumed on
   * replay; any later call to `replayDeferredDeepLink()` after a tab switch
   * must be a no-op so the SPA navigation stays soft (no browser reload).
   */
  it.each<[string, DeepLinkIntent, string]>([
    ["invite", { kind: "invite", token: "A7K9QX-V8M3K2", href: "/invite/A7K9QX-V8M3K2" }, "/clubs"],
    ["club", { kind: "club", slug: "kl-united", href: "/clubs/kl-united" }, "/sessions"],
    ["invite", { kind: "invite", token: "Z1", href: "/invite/Z1" }, "/chats"],
    ["club", { kind: "club", slug: "kl", href: "/clubs/kl" }, "/profile"],
  ])(
    "after replaying %s, switching bottom tab to %s does not hard-reload",
    (_kind, intent, tabPath) => {
      // 1. Initial replay from /auth/callback consumes the stash.
      stashDeepLink(intent);
      setLocation("/auth/callback");
      expect(replayDeferredDeepLink()).toBe("replayed");
      expect(peekDeepLink()).toBeNull();

      // 2. User taps a bottom-nav tab — soft navigation in the SPA.
      setLocation(tabPath);
      const result = replayDeferredDeepLink();

      // No second replay, no hard reload. Either outcome ("no intent left"
      // after consume, or "non-auth page" guard) is safe — the critical
      // invariant is that we did NOT call location.assign.
      expect(result).toMatch(/^skipped-/);
      expect((window.location.assign as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();
    },
  );
});
