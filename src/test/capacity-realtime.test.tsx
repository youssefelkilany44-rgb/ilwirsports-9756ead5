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
let removedChannels = 0;
let channelsCreated = 0;
let viewer: string | null = "user-capacity-test";
let countUnavailable = false;
vi.mock("@/lib/require-auth-client", () => ({ getClientUserId: () => viewer }));
vi.mock("@/lib/auth-boot", () => ({ authBoot: { subscribe: () => () => {} } }));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useRouter: () => ({
    preloadRoute: vi.fn().mockResolvedValue(undefined),
    navigate: vi.fn(),
    invalidate: vi.fn(),
  }),
  Link: ({ children }: { children: React.ReactNode }) => children,
}));
// This suite exercises the authenticated realtime path. Public cards keep
// their server-provided count and intentionally do not query the protected
// participants table, so the auth state must be explicit here.
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: viewer ? { id: viewer } : null,
    loading: false,
    session: null,
    isAuthenticated: true,
    isConfirmedAuthenticated: true,
    signOut: vi.fn(),
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: async (_name: string, args: { _session_ids: string[] }) => ({
      data: countUnavailable ? null : args._session_ids.map((session_id) => ({ session_id, joined_count: nextCount })),
      error: countUnavailable ? { code: "42501" } : null,
    }),
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    channel: () => {
      channelsCreated++;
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
    removeChannel: (_ch: any) => {
      removedChannels++;
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          // Component's capacity refetch is .eq("session_id").in("status", [...])
          // (was .eq().eq()); model the current chain so the count resolves.
          in: async () => ({ count: nextCount, error: null }),
        }),
      }),
    }),
  },
}));
vi.mock("framer-motion", () => {
  const passthrough = (tag: string) =>
    React.forwardRef<HTMLElement, any>(
      (
        { children, whileHover, whileTap, animate, initial, exit, transition, variants, ...rest },
        ref,
      ) => React.createElement(tag, { ref, ...rest }, children),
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
  removedChannels = 0;
  channelsCreated = 0;
  viewer = "user-capacity-test";
  countUnavailable = false;
});

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

// The capacity row splits taken/total across sibling spans, so match by
// the stable aria-label on the top-right "X of Y joined" pill, which the
// component re-renders from the same `taken` / `total` derived values.
const expectCount = (taken: number, total: number) => {
  const card = screen.getByTestId("premium-session-card");
  expect(within(card).getByLabelText(`${taken} of ${total} joined`)).toBeTruthy();
};

describe("PremiumSessionCard › realtime capacity", () => {
  it("loads real guest occupancy without subscribing to the private roster", async () => {
    viewer = null;
    nextCount = 1;
    render(<PremiumSessionCard s={{ ...base, capacity: 14, joined_count: null }} />);
    await flush();
    expectCount(1, 14);
    expect(channelsCreated).toBe(0);
  });

  it("never renders a failed count as zero or as all places available", async () => {
    viewer = null;
    countUnavailable = true;
    render(<PremiumSessionCard s={{ ...base, capacity: 14, joined_count: null }} />);
    await flush();
    const card = within(screen.getByTestId("premium-session-card"));
    expect(card.getByTestId("capacity-error")).toBeTruthy();
    expect(card.queryByText("0/14")).toBeNull();
    expect(card.queryByText("14 left")).toBeNull();
    expect(card.queryByTestId("capacity-progress")).toBeNull();
  });

  it("displays a proven empty session as zero", async () => {
    viewer = null;
    nextCount = 0;
    // No list count, so the card must read occupancy (a list-provided count
    // is trusted on first show and not re-read).
    render(<PremiumSessionCard s={{ ...base, capacity: 14, joined_count: null }} />);
    await flush();
    expectCount(0, 14);
  });

  it("trusts a list-provided count on first mount and re-reads only on events", async () => {
    let rpcCalls = 0;
    const { supabase } = await import("@/integrations/supabase/client");
    const original = supabase.rpc;
    (supabase as any).rpc = async (...args: any[]) => { rpcCalls++; return (original as any)(...args); };
    try {
      nextCount = 7;
      render(<PremiumSessionCard s={{ ...base, id: "s-trust" }} />);
      await flush();
      expect(rpcCalls).toBe(0);
      expectCount(2, 8);
      await act(async () => {
        pgChangeCb && pgChangeCb();
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(rpcCalls).toBe(1);
      expectCount(7, 8);
      // A later mount with the same list count (virtualized row returning)
      // was unsubscribed meanwhile, so it re-reads.
      cleanup();
      render(<PremiumSessionCard s={{ ...base, id: "s-trust" }} />);
      await flush();
      expect(rpcCalls).toBe(2);
    } finally {
      (supabase as any).rpc = original;
    }
  });

  it("updates instantly when a postgres_changes event fires", async () => {
    nextCount = 2;
    render(<PremiumSessionCard s={base} />);
    await flush();
    expectCount(2, 8);

    // Simulate another participant joining.
    nextCount = 5;
    await act(async () => {
      pgChangeCb && pgChangeCb();
      await Promise.resolve();
      await Promise.resolve();
    });
    expectCount(5, 8);

    // Hit capacity → full state.
    nextCount = 8;
    await act(async () => {
      pgChangeCb && pgChangeCb();
      await Promise.resolve();
      await Promise.resolve();
    });
    expectCount(8, 8);
    expect(
      within(screen.getByTestId("premium-session-card")).getByText(/Waitlist open/i),
    ).toBeTruthy();
  });

  it("recovers from CHANNEL_ERROR → SUBSCRIBED without getting stuck", async () => {
    nextCount = 3;
    render(<PremiumSessionCard s={{ ...base, joined_count: null }} />);
    await flush();
    expectCount(3, 8);

    await act(async () => {
      subscribeCb && subscribeCb("CHANNEL_ERROR");
      await Promise.resolve();
    });
    // Stale value remains visible (not wiped) so the row never goes blank.
    expectCount(3, 8);

    nextCount = 6;
    await act(async () => {
      subscribeCb && subscribeCb("SUBSCRIBED");
      pgChangeCb && pgChangeCb();
      await Promise.resolve();
      await Promise.resolve();
    });
    expectCount(6, 8);
  });

  it("removes its realtime channel on unmount (no leaked subscriptions)", async () => {
    nextCount = 2;
    const { unmount } = render(<PremiumSessionCard s={base} />);
    await flush();
    expect(channelsCreated).toBeGreaterThan(0);
    const before = removedChannels;
    unmount();
    // The card must release every channel it opened — leaking subscriptions
    // accumulates listeners and produces "stale capacity" bugs after navigation.
    expect(removedChannels).toBe(channelsCreated);
    expect(removedChannels).toBeGreaterThan(before);
  });

  it("does not leak channels across CHANNEL_ERROR recovery cycles", async () => {
    nextCount = 3;
    const { unmount } = render(<PremiumSessionCard s={base} />);
    await flush();

    // Two error→recovery cycles must not accumulate orphan channels beyond
    // what was created. The component is allowed to swap channels but must
    // remove each one it abandons.
    for (let i = 0; i < 2; i++) {
      await act(async () => {
        subscribeCb && subscribeCb("CHANNEL_ERROR");
        await Promise.resolve();
        subscribeCb && subscribeCb("SUBSCRIBED");
        await Promise.resolve();
      });
    }
    unmount();
    expect(removedChannels).toBe(channelsCreated);
  });
});
