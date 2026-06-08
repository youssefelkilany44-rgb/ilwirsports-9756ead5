/**
 * Regression: getClientUserId() (sync) and useUserId() (hook) must both
 * resolve the authoritative authBoot user across sign-in, invite acceptance,
 * onboarding, and sign-out states. Guards the Sprint 4.1E migration where
 * admin/onboarding routes stopped calling supabase.auth.get* and rely
 * entirely on authBoot.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { renderHook } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: vi
        .fn()
        .mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
      signOut: vi.fn(),
    },
  },
}));

import { useUserId } from "@/hooks/use-user-id";
import { getClientUserId } from "@/lib/require-auth-client";
import { authBoot } from "@/lib/auth-boot";

function mkUser(id: string) {
  return {
    id,
    email: `${id}@x.test`,
    user_metadata: {},
    app_metadata: {},
    aud: "authenticated",
    created_at: new Date().toISOString(),
  } as any;
}

function setBootState(user: any | null, ready = true) {
  // getState() returns the live state object; mutate it in place so both
  // sync (getClientUserId) and hook (useUserId initial render) reads see it.
  const s = authBoot.getState() as any;
  s.ready = ready;
  s.user = user;
  s.session = user ? { user, access_token: "tkn" } : null;
}

describe("user-id resolution across auth flows", () => {
  beforeEach(() => {
    setBootState(null);
  });

  it("getClientUserId() is null while loading and after sign-out", () => {
    setBootState(null, false);
    expect(getClientUserId()).toBeNull();
    setBootState(null, true);
    expect(getClientUserId()).toBeNull();
  });

  it("getClientUserId() returns the user id after sign-in", () => {
    setBootState(mkUser("user-signed-in"));
    expect(getClientUserId()).toBe("user-signed-in");
  });

  it("getClientUserId() reflects invite acceptance swapping the active user", () => {
    setBootState(mkUser("inviter"));
    expect(getClientUserId()).toBe("inviter");
    setBootState(mkUser("invited"));
    expect(getClientUserId()).toBe("invited");
  });

  it("getClientUserId() still resolves during onboarding state", () => {
    setBootState(mkUser("onboarder"));
    expect(getClientUserId()).toBe("onboarder");
  });

  it("useUserId() returns undefined while loading", () => {
    setBootState(null, false);
    const { result } = renderHook(() => useUserId());
    expect(result.current).toBeUndefined();
  });

  it("useUserId() returns the user id when ready and signed-in", () => {
    setBootState(mkUser("hook-user"));
    const { result } = renderHook(() => useUserId());
    expect(result.current).toBe("hook-user");
  });

  it("useUserId() returns null when ready and signed-out", () => {
    setBootState(null, true);
    const { result } = renderHook(() => useUserId());
    expect(result.current).toBeNull();
  });
});
