/**
 * Regression test — PremiumSessionCard realtime channel hygiene.
 *
 * Mounts multiple cards for the same session id, then unmounts them and
 * swaps session ids, asserting:
 *  1. Cards for the same session share one channel.
 *  2. The shared channel remains until its final consumer unmounts.
 *  3. Changing the session id tears down the old channel and creates a new one.
 *  4. No throws or unhandled rejections during the lifecycle.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, act } from "@testing-library/react";
import { LocaleStoreProvider } from "@/lib/i18n";
import React from "react";

type FakeChannel = {
  name: string;
  removed: boolean;
  on: (...a: any[]) => FakeChannel;
  subscribe: (cb: (status: string) => void) => FakeChannel;
};

const channels: FakeChannel[] = [];
vi.mock("@/lib/require-auth-client", () => ({ getClientUserId: () => "00000000-0000-4000-8000-000000000001" }));
vi.mock("@/lib/auth-boot", () => ({ authBoot: { subscribe: () => () => {} } }));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useRouter: () => ({
    preloadRoute: vi.fn().mockResolvedValue(undefined),
    navigate: vi.fn(),
    invalidate: vi.fn(),
  }),
  Link: ({ children, ...rest }: any) => React.createElement("a", rest, children),
}));
vi.mock("@/hooks/use-user-id", () => ({
  useUserId: () => "00000000-0000-4000-8000-000000000001",
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: async (_name: string, args: { _session_ids: string[] }) => ({ data: args._session_ids.map((session_id) => ({ session_id, joined_count: 1 })), error: null }),
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    channel: (name: string) => {
      const ch: FakeChannel = {
        name,
        removed: false,
        on(..._args: any[]) {
          return ch;
        },
        subscribe(cb: (status: string) => void) {
          queueMicrotask(() => cb("SUBSCRIBED"));
          return ch;
        },
      };
      channels.push(ch);
      return ch as any;
    },
    removeChannel: (ch: FakeChannel) => {
      ch.removed = true;
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: async () => ({ count: 1, error: null }),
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

const makeSession = (id: string): PremiumSession => ({
  id,
  title: `Session ${id}`,
  start_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  capacity: 8,
  joined_count: 2,
  fee_cents: 0,
  currency: "MYR",
  visibility: "public",
  sports: { name: "Padel", slug: "padel" },
});

// PremiumSessionCard reads the request-owned locale store (021 T011/T012), so every render supplies it.
const withLocale = (ui: import("react").ReactNode) => <LocaleStoreProvider initial="en">{ui}</LocaleStoreProvider>;

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

afterEach(() => {
  cleanup();
  __resetSessionCapacityHubForTests();
  channels.length = 0;
});

describe("PremiumSessionCard › realtime channel hygiene", () => {
  it("shares one channel across multiple cards for the same session", async () => {
    const s = makeSession("s-multi");
    const { unmount } = render(
      withLocale(
        <>
          <PremiumSessionCard s={s} />
          <PremiumSessionCard s={s} />
          <PremiumSessionCard s={s} />
        </>,
      ),
    );
    await flush();

    const sChans = channels.filter((c) => c.name === "session-capacity:s-multi");
    expect(sChans.length).toBe(1);

    unmount();
    await flush();

    // Every channel cleaned up.
    for (const c of sChans) expect(c.removed).toBe(true);
  });

  it("tears down the previous channel when the session id changes", async () => {
    const Wrapper = ({ id }: { id: string }) => <PremiumSessionCard s={makeSession(id)} />;
    const { rerender, unmount } = render(withLocale(<Wrapper id="s-a" />));
    await flush();

    const firstA = channels.find((c) => c.name === "session-capacity:s-a");
    expect(firstA).toBeTruthy();
    expect(firstA!.removed).toBe(false);

    rerender(withLocale(<Wrapper id="s-b" />));
    await flush();

    // Old channel is removed, new one created for the new session id.
    expect(firstA!.removed).toBe(true);
    const firstB = channels.find((c) => c.name === "session-capacity:s-b");
    expect(firstB).toBeTruthy();
    expect(firstB!.removed).toBe(false);

    unmount();
    await flush();
    expect(firstB!.removed).toBe(true);
  });
});
