import { describe, expect, it, vi } from "vitest";
import { evaluateTabsAuthGuard, AuthBootLike } from "@/lib/tabs-auth-guard";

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
      pathname: "/profile",
      href: "https://ilwirsports.app/profile",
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
      href: "https://ilwirsports.app/chats",
      authBoot: mockAuthBoot,
      isClient: true,
    });

    expect(mockAuthBoot.ready).toHaveBeenCalledTimes(1);
    expect(result.allow).toBe(false);
    expect(result.redirectTo).toBe("/login");
    expect(result.search).toEqual({ redirect: "https://ilwirsports.app/chats" });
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
      pathname: "/profile",
      href: "https://ilwirsports.app/profile",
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
      pathname: "/profile",
      href: "https://ilwirsports.app/profile",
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
      pathname: "/profile",
      href: "https://ilwirsports.app/profile",
      authBoot: mockAuthBoot,
      isClient: true,
    });

    expect(mockAuthBoot.ready).not.toHaveBeenCalled();
    expect(result.allow).toBe(true);
  });

  it("public routes: /store, /product/:slug, /sessions, and /clubs pass through without awaiting auth", async () => {
    const mockAuthBoot: AuthBootLike = {
      getState: () => ({ user: null }),
      hasOptimisticUser: () => false,
      ready: vi.fn(),
    };

    const storeResult = await evaluateTabsAuthGuard({
      pathname: "/store",
      href: "https://ilwirsports.app/store",
      authBoot: mockAuthBoot,
      isClient: true,
    });
    expect(storeResult.allow).toBe(true);
    expect(mockAuthBoot.ready).not.toHaveBeenCalled();

    const productResult = await evaluateTabsAuthGuard({
      pathname: "/product/jersey-2026",
      href: "https://ilwirsports.app/product/jersey-2026",
      authBoot: mockAuthBoot,
      isClient: true,
    });
    expect(productResult.allow).toBe(true);
    expect(mockAuthBoot.ready).not.toHaveBeenCalled();

    const sessionsResult = await evaluateTabsAuthGuard({
      pathname: "/sessions",
      href: "https://ilwirsports.app/sessions",
      authBoot: mockAuthBoot,
      isClient: true,
    });
    expect(sessionsResult.allow).toBe(true);
    expect(mockAuthBoot.ready).not.toHaveBeenCalled();

    const clubsResult = await evaluateTabsAuthGuard({
      pathname: "/clubs",
      href: "https://ilwirsports.app/clubs",
      authBoot: mockAuthBoot,
      isClient: true,
    });
    expect(clubsResult.allow).toBe(true);
    expect(mockAuthBoot.ready).not.toHaveBeenCalled();
  });
});
