/**
 * /sessions list channel budget: a list card must NOT open its own realtime
 * channel. The list query already returns batched occupancy per row; each card
 * used to open one postgres_changes channel, so a 30-card page held 30
 * channels. List surfaces pass liveCapacity={false}; the default stays true
 * for carousels and other single-card placements.
 */
import { describe, expect, it, afterEach, vi } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";

let channelsCreated = 0;

vi.mock("@/lib/require-auth-client", () => ({ getClientUserId: () => "user-list-test" }));
vi.mock("@/lib/auth-boot", () => ({ authBoot: { subscribe: () => () => {} } }));
vi.mock("@/hooks/use-user-id", () => ({ useUserId: () => "user-list-test" }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useRouter: () => ({
    preloadRoute: vi.fn().mockResolvedValue(undefined),
    navigate: vi.fn(),
    invalidate: vi.fn(),
  }),
  Link: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: { id: "user-list-test" },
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
      data: args._session_ids.map((session_id) => ({ session_id, joined_count: 5 })),
      error: null,
    }),
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    channel: () => {
      channelsCreated += 1;
      const ch: any = {
        on: () => ch,
        subscribe: () => ch,
      };
      return ch;
    },
    removeChannel: () => {},
    from: () => ({
      select: () => ({
        eq: () => ({
          in: async () => ({ count: 5, error: null }),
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
import { __resetSessionCapacityHubForTests } from "@/integrations/supabase/session-capacity-hub";

const base: PremiumSession = {
  id: "s-list",
  title: "List session",
  start_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  capacity: 14,
  joined_count: 3,
  fee_cents: 0,
  currency: "MYR",
  visibility: "public",
  sports: { name: "Padel", slug: "padel" },
};

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

afterEach(() => {
  cleanup();
  __resetSessionCapacityHubForTests();
  channelsCreated = 0;
});

describe("PremiumSessionCard › list surfaces stay channel-free", () => {
  it("liveCapacity={false} opens no realtime channel and shows the list count", async () => {
    render(<PremiumSessionCard s={base} liveCapacity={false} />);
    await flush();
    expect(channelsCreated).toBe(0);
    expect(screen.getByLabelText("3 of 14 joined")).toBeTruthy();
  });

  it("/sessions passes liveCapacity={false} to every list card", () => {
    const route = readFileSync(resolve(process.cwd(), "src/routes/_tabs.sessions.tsx"), "utf8");
    expect(route).toContain(
      "<PremiumSessionCard s={s} highlighted={highlighted} innerRef={innerRef} isPast={isPast} liveCapacity={false} />",
    );
  });

  it("the card skips the capacity hub when liveCapacity is false", () => {
    const card = readFileSync(
      resolve(process.cwd(), "src/components/cards/PremiumSessionCard.tsx"),
      "utf8",
    );
    const off = card.indexOf("if (!liveCapacity) {");
    const hub = card.indexOf("subscribeSessionCapacity(");
    expect(off).toBeGreaterThan(-1);
    expect(off).toBeLessThan(hub);
  });
});
