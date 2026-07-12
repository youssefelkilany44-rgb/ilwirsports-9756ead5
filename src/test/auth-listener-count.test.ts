/**
 * Regression: exactly one `supabase.auth.onAuthStateChange` subscriber
 * may exist in the app. A second listener causes:
 *  - duplicate lapse markers / deeplink replays per event,
 *  - 401 storms on sign-out (each listener races cache teardown),
 *  - flaky e2e auth flows.
 *
 * Side-effects (lapse marker, deferred deep-link replay) live inside the
 * single subscriber in `src/lib/auth-boot.ts`. Do NOT add another
 * `onAuthStateChange` call in `src/lib/auth.tsx` or anywhere else in `src/`.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/integrations/supabase/client", () => {
  const subscribers: Array<unknown> = [];
  return {
    supabase: {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
        onAuthStateChange: vi.fn((cb: unknown) => {
          subscribers.push(cb);
          return { data: { subscription: { unsubscribe: () => {} } } };
        }),
        signOut: vi.fn(),
      },
    },
    __subscribers: subscribers,
  };
});

describe("auth listener count", () => {
  beforeEach(async () => {
    vi.resetModules();
    const mod = await import("@/integrations/supabase/client");
    (
      mod as unknown as {
        supabase: { auth: { onAuthStateChange: { mockClear: () => void } } };
      }
    ).supabase.auth.onAuthStateChange.mockClear();
  });

  it("registers exactly one onAuthStateChange subscriber when auth-boot loads", async () => {
    const mod = await import("@/integrations/supabase/client");
    await import("@/lib/auth-boot");
    // Allow microtask queue (boot kicks off async).
    await new Promise((r) => setTimeout(r, 0));
    const onAuthStateChange = (
      mod as unknown as {
        supabase: { auth: { onAuthStateChange: { mock: { calls: unknown[] } } } };
      }
    ).supabase.auth.onAuthStateChange;
    expect(onAuthStateChange.mock.calls.length).toBe(1);
  });

  it("does not register an additional subscriber when useAuth is imported", async () => {
    const mod = await import("@/integrations/supabase/client");
    await import("@/lib/auth-boot");
    await import("@/lib/auth"); // exports useAuth
    await new Promise((r) => setTimeout(r, 0));
    const onAuthStateChange = (
      mod as unknown as {
        supabase: { auth: { onAuthStateChange: { mock: { calls: unknown[] } } } };
      }
    ).supabase.auth.onAuthStateChange;
    expect(onAuthStateChange.mock.calls.length).toBe(1);
  });
});
