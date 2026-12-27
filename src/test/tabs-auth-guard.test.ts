import { describe, expect, it, vi } from "vitest";
import { evaluateTabsAuthGuard, isPublicTabPath, AuthBootLike } from "@/lib/tabs-auth-guard";

describe("tabs beforeLoad auth guard (D05 / T172)", () => {
  it("path 1 (resolved-signed-in): allows navigation when session resolves during ready()", async () => {
    let hasResolvedUser = false;
    const mockAuthBoot: AuthBootLike = {
      getState: () => ({ user: hasResolvedUser ? { id: "u_123", email: "test@ilwirsports.app" } : null }),
      hasOptimisticUser: () => false,
      ready: vi.fn().mockImplementation(async () => {
        // Simulate async session resolution
        hasResolvedUser = true;
      }),
    };

    const result = await evaluateTabsAuthGuard({
      pathname: "/chats",
      href: "/chats",
      authBoot: mockAuthBoot,
      isClient: true,
    });

    expect(mockAuthBoot.ready).toHaveBeenCalledTimes(1);
    expect(result.allow).toBe(true);
    expect(result.redirectTo).toBeUndefined();
  });

  it("path 2 (resolved-signed-out): redirects to login when ready() resolves with no user", async () => {
    const mockAuthBoot: AuthBootLike = {
      getState: () => ({ user: null }),
      hasOptimisticUser: () => false,
      ready: vi.fn().mockResolvedValue(undefined),
    };

    const result = await evaluateTabsAuthGuard({
      pathname: "/chats",
      href: "/chats",
      authBoot: mockAuthBoot,
      isClient: true,
    });

    expect(mockAuthBoot.ready).toHaveBeenCalledTimes(1);
    expect(result.allow).toBe(false);
    expect(result.redirectTo).toBe("/login");
    expect(result.search).toEqual({ redirect: "/chats" });
  });

  it("path 3 (timeout): redirects to login when ready() times out after 900ms bound without session", async () => {
    const mockAuthBoot: AuthBootLike = {
      getState: () => ({ user: null }),
      hasOptimisticUser: () => false,
      ready: vi.fn().mockImplementation(async () => {
        // Simulate 900ms timeout boundary expiring with no session
        return new Promise((resolve) => setTimeout(resolve, 5));
      }),
    };

    const result = await evaluateTabsAuthGuard({
      pathname: "/chats",
      href: "/chats",
      authBoot: mockAuthBoot,
      isClient: true,
    });

    expect(mockAuthBoot.ready).toHaveBeenCalledTimes(1);
    expect(result.allow).toBe(false);
    expect(result.redirectTo).toBe("/login");
  });

  it("fast path: allows immediately when user is already synchronously known", async () => {
    const mockAuthBoot: AuthBootLike = {
      getState: () => ({ user: { id: "u_fast" } }),
      hasOptimisticUser: () => true,
      ready: vi.fn(),
    };

    const result = await evaluateTabsAuthGuard({
      pathname: "/chats",
      href: "/chats",
      authBoot: mockAuthBoot,
      isClient: true,
    });

    expect(mockAuthBoot.ready).not.toHaveBeenCalled();
    expect(result.allow).toBe(true);
  });

  it("fast path: allows immediately when optimistic user snapshot exists", async () => {
    const mockAuthBoot: AuthBootLike = {
      getState: () => ({ user: null }),
      hasOptimisticUser: () => true,
      ready: vi.fn(),
    };

    const result = await evaluateTabsAuthGuard({
      pathname: "/chats",
      href: "/chats",
      authBoot: mockAuthBoot,
      isClient: true,
    });

    expect(mockAuthBoot.ready).not.toHaveBeenCalled();
    expect(result.allow).toBe(true);
  });

  it("public routes: /store, /product/:slug, /sessions, /clubs and /profile pass through without awaiting auth", async () => {
    const mockAuthBoot: AuthBootLike = {
      getState: () => ({ user: null }),
      hasOptimisticUser: () => false,
      ready: vi.fn(),
    };

    for (const [pathname, href] of [
      ["/store", "/store"],
      ["/product/jersey-2026", "/product/jersey-2026"],
      ["/sessions", "/sessions"],
      ["/clubs", "/clubs"],
      ["/profile", "/profile"],
    ] as const) {
      const result = await evaluateTabsAuthGuard({
        pathname,
        href,
        authBoot: mockAuthBoot,
        isClient: true,
      });
      expect(result.allow, pathname).toBe(true);
      expect(mockAuthBoot.ready, pathname).not.toHaveBeenCalled();
    }
    expect(isPublicTabPath("/profile")).toBe(true);
  });
});
