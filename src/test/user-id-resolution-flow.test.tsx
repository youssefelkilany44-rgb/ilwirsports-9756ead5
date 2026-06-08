/**
 * Regression: useUserId() and getClientUserId() must both resolve the
 * authoritative authBoot user across sign-in, invite acceptance, and
 * onboarding states. This guards the admin/onboarding migration batch
 * (Sprint 4.1E) — these routes no longer call supabase.auth.get*, they
 * rely entirely on authBoot.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
      signOut: vi.fn(),
    },
  },
}));

import { useUserId } from "@/hooks/use-user-id";
import { getClientUserId } from "@/lib/require-auth-client";
import { authBoot } from "@/lib/auth-boot";

function mkUser(id: string, email = `${id}@x.test`) {
  return {
    id,
    email,
    user_metadata: {},
    app_metadata: {},
    aud: "authenticated",
    created_at: new Date().toISOString(),
  } as any;
}

function setBootState(user: any | null, ready = true) {
  // authBoot exposes an internal setState via subscribers; we drive it through
  // the documented onAuthStateChange-style update path by mutating its state
  // object directly for the test.
  const internal = authBoot as any;
  internal.state = {
    ready,
    session: user ? ({ user, access_token: "tkn" } as any) : null,
    user,
    optimisticUser: null,
  };
  internal.listeners?.forEach?.((fn: any) => fn(internal.state));
}

describe("user-id resolution across auth flows", () => {
  beforeEach(() => {
    setBootState(null);
  });

  it("returns undefined while auth is still loading (sign-in pending)", () => {
    setBootState(null, /* ready */ false);
    const { result } = renderHook(() => useUserId());
    expect(result.current).toBeUndefined();
    expect(getClientUserId()).toBeNull();
  });

  it("returns the user id after sign-in completes", () => {
    const u = mkUser("user-signed-in");
    setBootState(u);
    const { result } = renderHook(() => useUserId());
    expect(result.current).toBe("user-signed-in");
    expect(getClientUserId()).toBe("user-signed-in");
  });

  it("updates when an invite acceptance swaps the active user", () => {
    setBootState(mkUser("inviter"));
    const { result, rerender } = renderHook(() => useUserId());
    expect(result.current).toBe("inviter");

    act(() => setBootState(mkUser("invited")));
    rerender();
    expect(getClientUserId()).toBe("invited");
  });

  it("still resolves a user during the onboarding state", () => {
    const u = mkUser("onboarder");
    setBootState(u);
    const { result } = renderHook(() => useUserId());
    expect(result.current).toBe("onboarder");
    expect(getClientUserId()).toBe("onboarder");
  });

  it("returns null after sign-out", () => {
    setBootState(mkUser("temp"));
    expect(getClientUserId()).toBe("temp");
    act(() => setBootState(null));
    expect(getClientUserId()).toBeNull();
  });
});
