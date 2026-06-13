/**
 * Smoke test: `onboarding_started` cannot fire more than once per browser
 * tab even if `trackOnce` is called repeatedly across remounts.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

// Mock the supabase client so analytics persistence is a no-op.
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: null }, error: null }), getUser: async () => ({ data: { user: null }, error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) }, auth: { getUser: async () => ({ data: { user: null } }) },
    from: () => ({ insert: async () => ({ data: null, error: null }) }),
  },
}));

import {
  trackOnce,
  getAnalyticsBuffer,
  __resetAnalyticsBufferForTests,
} from "@/lib/analytics";

beforeEach(() => {
  __resetAnalyticsBufferForTests();
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {}
});

describe("onboarding_started hardening", () => {
  it("fires exactly once per browser even when trackOnce is called many times", () => {
    for (let i = 0; i < 5; i++) {
      trackOnce("onboarding_started", "onboarding_started");
    }
    const fired = getAnalyticsBuffer().filter(
      (e) => e.name === "onboarding_started",
    );
    expect(fired).toHaveLength(1);
  });

  it("simulates a per-tab guard preventing duplicate fires across remounts", () => {
    const simulateMount = () => {
      let firedInTab = false;
      try {
        firedInTab = sessionStorage.getItem("ilwir.onboarding.started") === "1";
        if (!firedInTab) sessionStorage.setItem("ilwir.onboarding.started", "1");
      } catch {}
      if (!firedInTab) trackOnce("onboarding_started", "onboarding_started");
    };
    simulateMount();
    simulateMount();
    simulateMount();
    const fired = getAnalyticsBuffer().filter(
      (e) => e.name === "onboarding_started",
    );
    expect(fired).toHaveLength(1);
  });
});
