import { describe, expect, it, vi } from "vitest";
import { evaluateTabsAuthGuard, AuthBootLike } from "@/lib/tabs-auth-guard";

describe("S-U04: zero-bounce auth on cold load", () => {
  it("allows immediate navigation with 0 redirects when optimistic session snapshot exists", async () => {
    const mockAuthBoot: AuthBootLike = {
      getState: () => ({ user: null }), // Supabase async session not yet resolved
      hasOptimisticUser: () => true,     // Persisted snapshot exists in localStorage
      ready: vi.fn().mockResolvedValue(undefined),
    };

    const protectedPaths = ["/sessions", "/chats", "/clubs", "/profile", "/compete"];

    for (const pathname of protectedPaths) {
      const result = await evaluateTabsAuthGuard({
        pathname,
        href: `https://ilwirsports.app${pathname}`,
        authBoot: mockAuthBoot,
        isClient: true,
      });

      // Assert 0 redirects to /login
      expect(result.allow).toBe(true);
      expect(result.redirectTo).toBeUndefined();
      // Fast path: should not even await ready()
      expect(mockAuthBoot.ready).not.toHaveBeenCalled();
    }
  });

  it("allows navigation when authBoot resolves with user during ready()", async () => {
    let resolvedUser: unknown = null;
    const mockAuthBoot: AuthBootLike = {
      getState: () => ({ user: resolvedUser }),
      hasOptimisticUser: () => false,
      ready: vi.fn().mockImplementation(async () => {
        // Simulating slow network fetch of Supabase session
        resolvedUser = { id: "u_999", email: "runner@ilwir.test" };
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

  it("NEGATIVE CONTROL: redirects to /login when storage is empty and ready() resolves without user", async () => {
    const mockAuthBoot: AuthBootLike = {
      getState: () => ({ user: null }),
      hasOptimisticUser: () => false,
      ready: vi.fn().mockResolvedValue(undefined),
    };

    const result = await evaluateTabsAuthGuard({
      pathname: "/profile",
      href: "https://ilwirsports.app/profile",
      authBoot: mockAuthBoot,
      isClient: true,
    });

    expect(result.allow).toBe(false);
    expect(result.redirectTo).toBe("/login");
    expect(result.search).toEqual({ redirect: "https://ilwirsports.app/profile" });
  });

  it("NEGATIVE CONTROL: redirects to /login when auth boot times out with no session", async () => {
    const mockAuthBoot: AuthBootLike = {
      getState: () => ({ user: null }),
      hasOptimisticUser: () => false,
      ready: vi.fn().mockImplementation(async () => {
        // Simulates timeout expiring without finding a user
      }),
    };

    // NOT /sessions: that path is deliberately public (isPublicTabPath) so guests
    // from ads, QR codes and Googlebot land on it without an auth wall - the fix
    // that unblocked AdSense. A negative control must use a genuinely gated tab.
    const result = await evaluateTabsAuthGuard({
      pathname: "/chats",
      href: "https://ilwirsports.app/chats",
      authBoot: mockAuthBoot,
      isClient: true,
    });

    expect(result.allow).toBe(false);
    expect(result.redirectTo).toBe("/login");
  });

  it("preserves access for public tab routes regardless of auth state", async () => {
    const mockAuthBoot: AuthBootLike = {
      getState: () => ({ user: null }),
      hasOptimisticUser: () => false,
      ready: vi.fn(),
    };

    const publicRoutes = ["/", "/store", "/product/test-jersey"];
    for (const pathname of publicRoutes) {
      const result = await evaluateTabsAuthGuard({
        pathname,
        href: `https://ilwirsports.app${pathname}`,
        authBoot: mockAuthBoot,
        isClient: true,
      });

      expect(result.allow).toBe(true);
      expect(mockAuthBoot.ready).not.toHaveBeenCalled();
    }
  });
});
