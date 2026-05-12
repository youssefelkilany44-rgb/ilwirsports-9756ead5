/**
 * Verifies the hydration-delay telemetry: the first server-fn call that
 * has to wait for Supabase session hydration emits exactly one
 * `ilwir:server-fn-hydration-delay` window event with `attempts` and
 * `waitedMs`, and subsequent delayed calls do NOT re-fire it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let getSessionMock: ReturnType<typeof vi.fn>;

vi.mock("@/integrations/supabase/client", () => {
  getSessionMock = vi.fn();
  return { supabase: { auth: { getSession: getSessionMock } } };
});

describe("hydration-delay telemetry", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("fires exactly once with attempts + waitedMs, only on a delayed call", async () => {
    // Re-import a fresh copy of the module so the one-shot flag is reset.
    const mod = await import("@/integrations/supabase/server-fn-headers");
    // Pull the same mocked client used by the module.
    const { supabase } = await import("@/integrations/supabase/client");
    const getSession = (supabase.auth as any).getSession as ReturnType<typeof vi.fn>;

    const events: Array<{ attempts: number; waitedMs: number }> = [];
    const listener = (e: Event) => {
      events.push((e as CustomEvent).detail);
    };
    window.addEventListener("ilwir:server-fn-hydration-delay", listener as EventListener);

    // Sequence: first call → empty session twice, then real token (delayed).
    getSession
      .mockResolvedValueOnce({ data: { session: null } })
      .mockResolvedValueOnce({ data: { session: null } })
      .mockResolvedValueOnce({ data: { session: { access_token: "tok-1" } } });

    // Helper: invoke the middleware client phase via the exported builder.
    const callOnce = async () => {
      const next = vi.fn(async () => "ok");
      const promise = (mod.attachSupabaseAuthHeader as any)._handler
        ? (mod.attachSupabaseAuthHeader as any)._handler({ next })
        : // Fallback: read the client fn off the middleware definition.
          (mod.attachSupabaseAuthHeader as any).options.client({ next });
      await vi.runAllTimersAsync();
      await promise;
      return next;
    };

    const next1 = await callOnce();
    expect(next1).toHaveBeenCalledWith({ headers: { Authorization: "Bearer tok-1" } });
    expect(events).toHaveLength(1);
    expect(events[0].attempts).toBeGreaterThan(1);
    expect(typeof events[0].waitedMs).toBe("number");
    expect(events[0].waitedMs).toBeGreaterThanOrEqual(0);

    // Second delayed call MUST NOT re-fire telemetry (one-shot).
    getSession
      .mockResolvedValueOnce({ data: { session: null } })
      .mockResolvedValueOnce({ data: { session: { access_token: "tok-2" } } });
    await callOnce();
    expect(events).toHaveLength(1);

    // Third call: token immediately — no telemetry either.
    getSession.mockResolvedValueOnce({
      data: { session: { access_token: "tok-3" } },
    });
    await callOnce();
    expect(events).toHaveLength(1);

    window.removeEventListener(
      "ilwir:server-fn-hydration-delay",
      listener as EventListener,
    );
  });
});
