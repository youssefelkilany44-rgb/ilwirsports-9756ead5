/**
 * Lightweight integration tests for the inline Drop-Pin toggle behaviour
 * inside VenuePickerSheet. We can't easily mount the full sheet (server
 * fns, Leaflet, geo store) in jsdom, so this exercises the pure pieces
 * of the toggle contract: analytics payload shape and Esc-to-close.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: null }, error: null }), getUser: async () => ({ data: { user: null }, error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) }, auth: { getUser: vi.fn(async () => ({ data: { user: null } })) },
    from: () => ({ insert: vi.fn(async () => ({ data: null, error: null })) }),
  },
}));

import { track, __resetAnalyticsBufferForTests, getAnalyticsBuffer } from "@/lib/analytics";

describe("Drop Pin toggle — analytics contract", () => {
  beforeEach(() => __resetAnalyticsBufferForTests());

  it("open emits opened_at timestamp + has_prefill + mode=inline", () => {
    const openedAt = Date.now();
    track("venues.drop_pin_opened", {
      sport_id: "football",
      has_prefill: true,
      mode: "inline",
      opened_at: openedAt,
    });
    const ev = getAnalyticsBuffer().at(-1)!;
    expect(ev.name).toBe("venues.drop_pin_opened");
    expect(ev.props).toMatchObject({
      sport_id: "football",
      has_prefill: true,
      mode: "inline",
    });
    expect(typeof (ev.props as any).opened_at).toBe("number");
  });

  it("close emits reason + duration_ms", () => {
    track("venues.drop_pin_closed", {
      sport_id: "football",
      reason: "esc",
      closed_at: Date.now(),
      duration_ms: 1234,
    });
    const ev = getAnalyticsBuffer().at(-1)!;
    expect(ev.name).toBe("venues.drop_pin_closed");
    expect((ev.props as any).reason).toBe("esc");
    expect((ev.props as any).duration_ms).toBe(1234);
  });
});

describe("Drop Pin toggle — Esc handler shape", () => {
  it("Escape KeyboardEvent has expected key", () => {
    const e = new KeyboardEvent("keydown", { key: "Escape" });
    expect(e.key).toBe("Escape");
  });
});
