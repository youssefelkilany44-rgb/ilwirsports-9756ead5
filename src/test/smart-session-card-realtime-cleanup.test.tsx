/**
 * Regression test — SmartSessionCard realtime channel hygiene.
 *
 * Historical issue: the home carousel wrapped every card in its own
 * `smart-sp:<session>:<instance>` channel, so N cards for N sessions opened N
 * channels (plus the shared `session-capacity:` channel the inner
 * PremiumSessionCard already used). This pins the fix:
 *
 *  1. SmartSessionCard opens NO channel of its own — it rides the shared
 *     per-session hub.
 *  2. Several cards for the same session share exactly ONE channel.
 *  3. Cards for different sessions get one channel each (no over-merging).
 *  4. Unmount removes the channel; swapping the session id tears down the old.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, act } from "@testing-library/react";
import React from "react";

type FakeChannel = {
  name: string;
  removed: boolean;
  on: (...a: any[]) => FakeChannel;
  subscribe: (cb: (status: string) => void) => FakeChannel;
};

const channels: FakeChannel[] = [];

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
vi.mock("@/hooks/use-motion-preference", () => ({
  useMotionPreference: () => ({ reduced: true }),
}));
vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({ t: (k: string) => k }),
}));
// Isolate SmartSessionCard: the inner card is a stub, so any channel created
// here is unambiguously SmartSessionCard's own doing.
vi.mock("@/components/cards/PremiumSessionCard", () => ({
  PremiumSessionCard: ({ s }: { s: any }) => React.createElement("div", { "data-testid": "premium" }, s.id),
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
          in: async () => ({ count: 1, error: null }),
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

import { SmartSessionCard } from "@/components/home/SmartSessionCard";
import { __resetSessionCapacityHubForTests } from "@/integrations/supabase/session-capacity-hub";

const makeSession = (id: string) => ({ id, title: `Session ${id}` });

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
};

afterEach(() => {
  cleanup();
  __resetSessionCapacityHubForTests();
  channels.length = 0;
});

describe("SmartSessionCard › realtime channel hygiene", () => {
  it("opens no per-card channel — only the shared per-session channel", async () => {
    const { unmount } = render(<SmartSessionCard session={makeSession("s-one")} />);
    await flush();

    expect(channels.filter((c) => c.name.startsWith("smart-sp:"))).toHaveLength(0);
    const shared = channels.filter((c) => c.name === "session-capacity:s-one");
    expect(shared).toHaveLength(1);

    unmount();
    await flush();
    expect(shared[0].removed).toBe(true);
  });

  it("shares ONE channel across many cards for the same session", async () => {
    const s = makeSession("s-multi");
    const { unmount } = render(
      <>
        <SmartSessionCard session={s} />
        <SmartSessionCard session={s} />
        <SmartSessionCard session={s} />
      </>,
    );
    await flush();

    expect(channels.filter((c) => c.name === "session-capacity:s-multi")).toHaveLength(1);
    expect(channels).toHaveLength(1);

    unmount();
    await flush();
    for (const c of channels) expect(c.removed).toBe(true);
  });

  it("keeps distinct sessions on distinct channels (no over-merging)", async () => {
    const { unmount } = render(
      <>
        <SmartSessionCard session={makeSession("s-a")} />
        <SmartSessionCard session={makeSession("s-b")} />
      </>,
    );
    await flush();

    expect(channels.filter((c) => c.name === "session-capacity:s-a")).toHaveLength(1);
    expect(channels.filter((c) => c.name === "session-capacity:s-b")).toHaveLength(1);

    unmount();
    await flush();
    for (const c of channels) expect(c.removed).toBe(true);
  });

  it("tears down the old channel when the session id changes", async () => {
    const Wrapper = ({ id }: { id: string }) => <SmartSessionCard session={makeSession(id)} />;
    const { rerender, unmount } = render(<Wrapper id="s-a" />);
    await flush();

    const firstA = channels.find((c) => c.name === "session-capacity:s-a");
    expect(firstA).toBeTruthy();
    expect(firstA!.removed).toBe(false);

    rerender(<Wrapper id="s-b" />);
    await flush();

    expect(firstA!.removed).toBe(true);
    const firstB = channels.find((c) => c.name === "session-capacity:s-b");
    expect(firstB).toBeTruthy();
    expect(firstB!.removed).toBe(false);

    unmount();
    await flush();
    expect(firstB!.removed).toBe(true);
  });
});
