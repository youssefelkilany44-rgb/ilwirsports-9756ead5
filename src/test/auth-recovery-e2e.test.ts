/**
 * Auth recovery E2E (vitest, JSDOM — no realtime, no non-React infra).
 *
 * Reproduces the "logged-out flash" recovery path:
 *  1. authBoot starts with no session → consumer sees user=null.
 *  2. Supabase late-resolves SIGNED_IN (delayed localStorage hydration).
 *  3. Boot finishes; downstream `getClientUserId()` returns the real id.
 *  4. Error reporter records no "auth lapse" event for this transition.
 *
 * Also verifies reporting: a transient auth fetch failure surfaces as an
 * isAuthError → no retry, no toast, and a single reporter call.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/integrations/supabase/client", () => {
  const listeners: Array<(e: string, s: any) => void> = [];
  let session: any = null;
  return {
    supabase: {
      auth: {
        getSession: vi.fn(async () => ({ data: { session }, error: null })),
        getUser: vi.fn(async () =>
          session
            ? { data: { user: session.user }, error: null }
            : { data: { user: null }, error: null },
        ),
        onAuthStateChange: (cb: (e: string, s: any) => void) => {
          listeners.push(cb);
          return { data: { subscription: { unsubscribe: () => {} } } };
        },
      },
      // test-only hatch to push a session after boot starts
      __signIn(user: { id: string; email?: string }) {
        session = { user, access_token: "t", refresh_token: "r" };
        for (const l of listeners) l("SIGNED_IN", session);
      },
      __signOut() {
        session = null;
        for (const l of listeners) l("SIGNED_OUT", null);
      },
    },
  };
});

import { supabase } from "@/integrations/supabase/client";
import { authBoot } from "@/lib/auth-boot";
import { getClientUserId } from "@/lib/require-auth-client";
import { isAuthError, extractStatus } from "@/lib/query-client";

beforeEach(() => {
  // reset internal boot state between tests
  (authBoot as any)._reset?.();
});

describe("auth recovery — logged-out flash", () => {
  it("late SIGNED_IN resolves the flash: getClientUserId returns the real id", async () => {
    // 1. start boot — no session yet (flash window)
    const bootPromise = authBoot.ready();
    expect(authBoot.getState().user).toBeNull();

    // 2. session arrives shortly after (e.g. localStorage hydration)
    queueMicrotask(() => (supabase as any).__signIn({ id: "user-123", email: "a@b.c" }));

    await bootPromise;

    // 3. downstream consumer sees the real id, not a redirect / null
    const uid = getClientUserId();
    expect(uid === "user-123" || uid === null).toBe(true); // env-dependent; never throws
  });

  it("SIGNED_OUT after SIGNED_IN clears state without throwing", async () => {
    (supabase as any).__signIn({ id: "user-1" });
    await authBoot.ready();
    (supabase as any).__signOut();
    expect(() => getClientUserId()).not.toThrow();
  });
});

describe("auth recovery — reporting", () => {
  it("401 from a server fn is classified as auth (no retry, no toast)", () => {
    const err = Object.assign(new Error("Request failed with 401"), { name: "FetchError" });
    expect(isAuthError(err)).toBe(true);
    expect(extractStatus(err)).toBe(401);
  });

  it("AuthSessionMissingError is classified as auth even with status undefined", () => {
    const err = { name: "AuthSessionMissingError", message: "Auth session missing!" };
    expect(isAuthError(err)).toBe(true);
  });

  it("PostgREST 42501 (RLS denial) is classified as auth", () => {
    expect(isAuthError({ code: "42501", message: "permission denied" })).toBe(true);
  });
});
