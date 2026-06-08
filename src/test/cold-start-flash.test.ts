/**
 * P0 regression: cold-start auth race must not produce a logged-out flash on
 * protected top-level routes (settings.*, notifications, onboarding,
 * rewards.achievements, etc.) that historically used a bespoke
 * `supabase.auth.getSession()` `beforeLoad` guard.
 *
 * The race: route mounts → calls `getSession()` before Supabase has restored
 * its session from localStorage → `data.session` is null → `throw redirect("/login")`
 * → signed-in user briefly sees /login (visible flash).
 *
 * Fix: `requireAuthClient()` awaits `authBoot.ready()` (≤900ms hard timeout)
 * and reads canonical state. This test simulates a slow Supabase restore and
 * asserts no spurious redirect fires for a signed-in user.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Module mocks must be hoisted; defer the dynamic import until each test.
vi.mock("@/integrations/supabase/client", () => {
  let resolveSession: (s: any) => void = () => {};
  const sessionPromise = new Promise((res) => { resolveSession = res; });
  const sub = { subscription: { unsubscribe: vi.fn() } };
  return {
    supabase: {
      auth: {
        getSession: vi.fn(() => sessionPromise.then((session) => ({ data: { session } }))),
        onAuthStateChange: vi.fn(() => sub),
      },
    },
    __resolveSession: (s: any) => resolveSession(s),
  };
});

vi.mock("@tanstack/react-router", () => {
  class RedirectError extends Error {
    opts: unknown;
    constructor(opts: unknown) {
      super("redirect");
      this.opts = opts;
    }
  }
  return {
    redirect: (opts: unknown) => new RedirectError(opts),
  };
});

describe("requireAuthClient — cold start (P0 logged-out flash)", () => {
  beforeEach(() => {
    vi.resetModules();
    (globalThis as any).window = globalThis;
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("does NOT redirect a signed-in user even when getSession resolves slowly", async () => {
    const clientMod: any = await import("@/integrations/supabase/client");
    const { requireAuthClient } = await import("@/lib/require-auth-client");

    // Resolve session AFTER requireAuthClient is awaiting — simulating the race.
    const gatePromise = requireAuthClient();
    setTimeout(() => {
      clientMod.__resolveSession({
        user: { id: "user-abc", email: "u@x.com" },
        access_token: "t",
      });
    }, 25);

    // Must not throw a redirect — user is signed in (after boot settles).
    await expect(gatePromise).resolves.toBeUndefined();
  });

  it("DOES redirect a signed-out user after boot resolves with null", async () => {
    const clientMod: any = await import("@/integrations/supabase/client");
    const { requireAuthClient } = await import("@/lib/require-auth-client");

    const gatePromise = requireAuthClient();
    setTimeout(() => clientMod.__resolveSession(null), 10);

    await expect(gatePromise).rejects.toMatchObject({ opts: { to: "/login" } });
  });
});
