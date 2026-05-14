/**
 * Simulates Supabase realtime events for PremiumSessionCard's capacity row
 * and asserts the UI updates instantly and never gets stuck on a stale
 * value across SUBSCRIBED → CHANNEL_ERROR → SUBSCRIBED transitions.
 *
 * The supabase client is mocked: a controllable channel records the
 * postgres_changes callback + subscribe-status callback so the test can
 * push events synchronously, and `from(...).select(...)...eq(...)`
 * returns whatever count we want for each refetch.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, act, within } from "@testing-library/react";
import React from "react";

let nextCount = 0;
let pgChangeCb: (() => void) | null = null;
let subscribeCb: ((status: string) => void) | null = null;

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    channel: () => {
      const ch: any = {
        on: (_evt: string, _cfg: any, cb: () => void) => {
          pgChangeCb = cb;
          return ch;
        },
        subscribe: (cb: (status: string) => void) => {
          subscribeCb = cb;
          // Default: emit SUBSCRIBED on next tick so the test can override.
          queueMicrotask(() => subscribeCb && subscribeCb("SUBSCRIBED"));
          return ch;
        },
      };
      return ch;
    },
    removeChannel: () => {},
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: async () => ({ count: nextCount, error: null }),
        }),
      }),
    }),
  },
}));
vi.mock("framer-motion", () => {
  const passthrough = (tag: string) =>
    React.forwardRef<HTMLElement, any>(
      ({ children, whileHover, whileTap, animate, initial, exit, transition, variants, ...rest }, ref) =>
        React.createElement(tag, { ref, ...rest }, children),
    );
  const motion = new Proxy({}, { get: (_t, k: string) => passthrough(k) });
  return {
    motion,
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    useReducedMotion: () => true,
  };
});

import { PremiumSessionCard, type PremiumSession } from "@/components/cards/PremiumSessionCard";

const base: PremiumSession = {
  id: "s-rt",
  title: "Realtime test",
  start_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  capacity: 8,
  joined_count: 2,
  fee_cents: 0,
  currency: "MYR",
  visibility: "public",
  sports: { name: "Padel", slug: "padel" },
};

afterEach(() => {
  cleanup();
  pgChangeCb = null;
  subscribeCb = null;
  nextCount = 0;
});

const flush = async () => {
  // Let queued microtasks (subscribe callback, fetchCount promise) settle.
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe("PremiumSessionCard › realtime capacity", () => {
  it("updates instantly when a postgres_changes event fires", async () => {
    nextCount = 2;
    render(<PremiumSessionCard s={base} />);
    await flush();
    const card = screen.getByTestId("premium-session-card");
    expect(within(card).getByText(/2\s*\/\s*8 joined/)).toBeTruthy();

    // Simulate another participant joining: count jumps to 5.
    nextCount = 5;
    await act(async () => {
      pgChangeCb && pgChangeCb();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(within(card).getByText(/5\s*\/\s*8 joined/)).toBeTruthy();

    // Simulate hitting capacity: 8/8, full state.
    nextCount = 8;
    await act(async () => {
      pgChangeCb && pgChangeCb();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(within(card).getByText(/8\s*\/\s*8 joined/)).toBeTruthy();
    // "Waitlist open" indicates `full` derived state.
    expect(within(card).getByText(/Waitlist open/i)).toBeTruthy();
  });

  it("recovers from CHANNEL_ERROR → SUBSCRIBED without getting stuck", async () => {
    nextCount = 3;
    render(<PremiumSessionCard s={base} />);
    await flush();
    const card = screen.getByTestId("premium-session-card");
    expect(within(card).getByText(/3\s*\/\s*8 joined/)).toBeTruthy();

    // Channel drops.
    await act(async () => {
      subscribeCb && subscribeCb("CHANNEL_ERROR");
      await Promise.resolve();
    });
    // The capacity number itself must remain usable — not stuck on a stale
    // skeleton or wiped to "—". We previously had a count, so the row keeps
    // showing "3 / 8 joined" with an offline indicator.
    expect(within(card).getByText(/3\s*\/\s*8 joined/)).toBeTruthy();

    // Channel comes back, new event arrives with a new count.
    nextCount = 6;
    await act(async () => {
      subscribeCb && subscribeCb("SUBSCRIBED");
      pgChangeCb && pgChangeCb();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(within(card).getByText(/6\s*\/\s*8 joined/)).toBeTruthy();
  });
});
