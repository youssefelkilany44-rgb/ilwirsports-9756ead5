import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useLayoutEffect } from "react";

const mocks = vi.hoisted(() => ({ getSession: vi.fn(), callback: null as any }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: {
  getSession: mocks.getSession,
  onAuthStateChange: vi.fn((cb: any) => { mocks.callback = cb; return { data: { subscription: { unsubscribe() {} } } }; }),
  signOut: vi.fn(),
} } }));
vi.mock("@/lib/nav-log", () => ({ navLog: vi.fn() }));
vi.mock("@/lib/auth-lapse", () => ({ clearAuthLapse: vi.fn(), markAuthLapse: vi.fn() }));
vi.mock("@/lib/deferred-deeplink", () => ({ consumeDeepLink: vi.fn(), peekDeepLink: vi.fn() }));
vi.mock("@/lib/error-reporter", () => ({ reportClientError: vi.fn() }));
const session = (id: string) => ({ user: { id } });

beforeEach(() => {
  vi.resetModules();
  window.localStorage.clear();
  window.sessionStorage.clear();
  mocks.getSession.mockReset().mockResolvedValue({ data: { session: session("A") } });
  mocks.callback = null;
});
afterEach(cleanup);

describe("confirmed auth actor transitions", () => {
  it("does not mistake a failed session read for confirmed anonymity or clear a draft", async () => {
    window.sessionStorage.setItem("ilwir_kit_draft:A:product:revision", "private");
    mocks.getSession.mockResolvedValue({ data: { session: null }, error: new Error("offline") });
    const { authBoot } = await import("@/lib/auth-boot");
    await authBoot.ready();
    expect(authBoot.getState().ready).toBe(true);
    expect(authBoot.getState().authConfirmed).toBe(false);
    expect(window.sessionStorage.getItem("ilwir_kit_draft:A:product:revision")).toBe("private");
  });

  it("exposes batched A -> B -> A and explicit sign-out boundaries, but not token refresh", async () => {
    const { authBoot } = await import("@/lib/auth-boot");
    await authBoot.ready();
    const { useAuth } = await import("@/lib/auth");
    const { result } = renderHook(() => useAuth());
    const initial = result.current.actorRevision;
    act(() => mocks.callback("TOKEN_REFRESHED", session("A")));
    expect(result.current.actorRevision).toBe(initial);
    act(() => {
      mocks.callback("SIGNED_IN", session("B"));
      mocks.callback("SIGNED_IN", session("A"));
    });
    expect(result.current.user?.id).toBe("A");
    expect(result.current.actorRevision).toBe(initial + 2);
    act(() => mocks.callback("SIGNED_OUT", null));
    const signedOut = result.current.actorRevision;
    act(() => mocks.callback("SIGNED_OUT", null));
    expect(result.current.actorRevision).toBe(signedOut + 1);
  });

  it("updates mounted consumers immediately and does not mutate a previous snapshot", async () => {
    const { authBoot } = await import("@/lib/auth-boot");
    await authBoot.ready();
    const { useAuth } = await import("@/lib/auth");
    const { result } = renderHook(() => useAuth());
    const before = authBoot.getState();
    expect(result.current.user?.id).toBe("A");
    act(() => mocks.callback("SIGNED_OUT", null));
    expect(result.current.user).toBeNull();
    expect(before.user?.id).toBe("A");
    act(() => mocks.callback("SIGNED_IN", session("B")));
    expect(result.current.user?.id).toBe("B");
  });

  it("does not allow a delayed initial read to overwrite a newer actor event", async () => {
    let resolve!: (value: any) => void;
    mocks.getSession.mockReturnValue(new Promise((done) => { resolve = done; }));
    const { authBoot } = await import("@/lib/auth-boot");
    mocks.callback("SIGNED_IN", session("B"));
    resolve({ data: { session: session("A") } });
    await authBoot.ready();
    // ready already resolved from the event; drain the separate initial-read chain.
    await new Promise((done) => setTimeout(done, 0));
    expect(authBoot.getState().user?.id).toBe("B");
  });

  it("catches a transition between render and passive subscription", async () => {
    const { authBoot } = await import("@/lib/auth-boot");
    await authBoot.ready();
    const { useAuth } = await import("@/lib/auth");
    const { result } = renderHook(() => {
      const auth = useAuth();
      useLayoutEffect(() => { mocks.callback("SIGNED_OUT", null); }, []);
      return auth;
    });
    expect(result.current.user).toBeNull();
  });
});
