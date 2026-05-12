/**
 * Verifies the hydration-delay telemetry: the first call that has to wait
 * for Supabase session hydration emits exactly one
 * `ilwir:server-fn-hydration-delay` window event with `attempts` and
 * `waitedMs`. Subsequent delayed calls do NOT re-fire it (one-shot).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: vi.fn() } },
}));

import { supabase } from "@/integrations/supabase/client";
import {
  getAccessTokenWithRetry,
  __resetHydrationTelemetryForTests,
} from "@/integrations/supabase/server-fn-headers";

const getSession = supabase.auth.getSession as unknown as ReturnType<typeof vi.fn>;

describe("hydration-delay telemetry", () => {
  let events: Array<{ attempts: number; waitedMs: number }>;
  const listener = (e: Event) => {
    events.push((e as CustomEvent).detail);
  };

  beforeEach(() => {
    __resetHydrationTelemetryForTests();
    getSession.mockReset();
    events = [];
    window.addEventListener(
      "ilwir:server-fn-hydration-delay",
      listener as EventListener,
    );
  });
  afterEach(() => {
    window.removeEventListener(
      "ilwir:server-fn-hydration-delay",
      listener as EventListener,
    );
  });

  it("fires exactly once with attempts + waitedMs across multiple delayed calls", async () => {
    // 1st call: 2 empty attempts then a token (delayed → telemetry).
    getSession
      .mockResolvedValueOnce({ data: { session: null } })
      .mockResolvedValueOnce({ data: { session: { access_token: "tok-1" } } });

    const t1 = await getAccessTokenWithRetry();
    expect(t1).toBe("tok-1");
    expect(events).toHaveLength(1);
    expect(events[0].attempts).toBeGreaterThan(1);
    expect(typeof events[0].waitedMs).toBe("number");
    expect(events[0].waitedMs).toBeGreaterThanOrEqual(0);

    // 2nd call also delayed — telemetry must NOT re-fire.
    getSession
      .mockResolvedValueOnce({ data: { session: null } })
      .mockResolvedValueOnce({ data: { session: { access_token: "tok-2" } } });
    const t2 = await getAccessTokenWithRetry();
    expect(t2).toBe("tok-2");
    expect(events).toHaveLength(1);

    // 3rd call: token immediately — no telemetry either.
    getSession.mockResolvedValueOnce({
      data: { session: { access_token: "tok-3" } },
    });
    const t3 = await getAccessTokenWithRetry();
    expect(t3).toBe("tok-3");
    expect(events).toHaveLength(1);
  });

  it("does not fire telemetry when the very first attempt yields a token", async () => {
    getSession.mockResolvedValueOnce({
      data: { session: { access_token: "tok-immediate" } },
    });
    const t = await getAccessTokenWithRetry();
    expect(t).toBe("tok-immediate");
    expect(events).toHaveLength(0);
  });
});
