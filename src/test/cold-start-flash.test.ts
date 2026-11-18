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
import { describe, it, expect, vi } from "vitest";

let nextSession: any = null;
let resolveCurrent: ((s: any) => void) | null = null;
let onAuthEvent: ((event: string, session: any) => void) | null = null;

vi.mock("@/integrations/supabase/client", () => {
  const sub = { subscription: { unsubscribe: vi.fn() } };
  return {
    supabase: {
      auth: {
        getSession: vi.fn(
          () =>
            new Promise((res) => {
              resolveCurrent = (s) => res({ data: { session: s } });
            }),
        ),
        onAuthStateChange: vi.fn((listener) => {
          onAuthEvent = listener;
          return { data: sub };
        }),
      },
    },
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
  return { redirect: (opts: unknown) => new RedirectError(opts) };
});

describe("requireAuthClient — cold start (P0 logged-out flash)", () => {
  it("does NOT redirect a signed-in user even when getSession resolves slowly", async () => {
    (globalThis as any).window = globalThis;
    vi.resetModules();
    resolveCurrent = null;
    nextSession = {
      user: { id: "user-abc", email: "u@x.com" },
      access_token: "t",
    };

    const { requireAuthClient } = await import("@/lib/require-auth-client");
    const gatePromise = requireAuthClient();

    // Resolve session AFTER requireAuthClient is awaiting — simulating the race.
    setTimeout(() => resolveCurrent?.(nextSession), 25);

    await expect(gatePromise).resolves.toBeUndefined();
  });

  it("does not redirect when auth is unconfirmed at the 900ms watchdog and SIGNED_IN arrives late", async () => {
    vi.useFakeTimers();
    try {
      (globalThis as any).window = globalThis;
      vi.resetModules();
      resolveCurrent = null;
      onAuthEvent = null;
      const { requireAuthClient } = await import("@/lib/require-auth-client");
      const gatePromise = requireAuthClient({ from: "/join/rsx-9pm-to-11-pm-amvh" });
      let completed = false;
      void gatePromise.then(() => { completed = true; }, () => { completed = true; });

      await vi.advanceTimersByTimeAsync(1_050);
      expect(completed).toBe(false); // 900ms means UNKNOWN, not ANONYMOUS

      const lateSession = { user: { id: "user-late", email: "late@x.com" }, access_token: "t" };
      (onAuthEvent as unknown as (event: string, session: any) => void)("SIGNED_IN", lateSession);
      await expect(gatePromise).resolves.toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows bounded timeout recovery while preserving the session invite when auth never confirms", async () => {
    vi.useFakeTimers();
    try {
      (globalThis as any).window = globalThis;
      vi.resetModules();
      resolveCurrent = null;
      onAuthEvent = null;
      const { requireAuthClient, AUTH_CONFIRM_GRACE_MS } = await import("@/lib/require-auth-client");
      const gatePromise = requireAuthClient({ from: "/join/rsx-9pm-to-11-pm-amvh" });
      const observed = gatePromise.then(
        () => ({ redirected: false }),
        (error: any) => ({ redirected: true, error }),
      );

      await vi.advanceTimersByTimeAsync(900 + AUTH_CONFIRM_GRACE_MS + 50);
      const result = await observed;
      expect(result.redirected).toBe(true);
      expect("error" in result ? result.error : null).toMatchObject({
        opts: { to: "/login", search: {
          redirect: "/join/rsx-9pm-to-11-pm-amvh",
          oauth_error: "timeout",
        } },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("DOES redirect a signed-out user after boot resolves with null", async () => {
    (globalThis as any).window = globalThis;
    vi.resetModules();
    resolveCurrent = null;
    nextSession = null;

    const { requireAuthClient } = await import("@/lib/require-auth-client");
    const gatePromise = requireAuthClient();
    setTimeout(() => resolveCurrent?.(null), 10);

    await expect(gatePromise).rejects.toMatchObject({ opts: { to: "/login" } });
  });
});
