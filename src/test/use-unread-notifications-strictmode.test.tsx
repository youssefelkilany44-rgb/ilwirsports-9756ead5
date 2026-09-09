/**
 * Regression: under React StrictMode the unread-notifications hook used to
 * call `.on('postgres_changes', ...)` on a channel that was already
 * subscribed by the previous (StrictMode-discarded) mount, surfacing as:
 *
 *   "cannot add `postgres_changes` callbacks for realtime:unread-notifs:<id>
 *    after `subscribe()`"
 *
 * The hook now consumes the shared per-user realtime hub (ONE channel per
 * user, ref-counted). This test renders the hook under `<StrictMode>`
 * (forcing the double mount/unmount/mount cycle) plus a second simultaneous
 * mount, and asserts the new invariants:
 *   1. N mounts create exactly ONE channel (the shared hub)
 *   2. `.on()` is only ever called before `.subscribe()` on that channel
 *   3. cleanup removes the channel only after the LAST consumer unmounts
 *   4. no `reportClientError` is fired (no subscribe-guard collision)
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { StrictMode } from "react";

vi.mock("@/hooks/use-user-id", () => ({ useUserId: () => "user-strict-mode" }));

const reportClientError = vi.fn();
vi.mock("@/lib/error-reporter", () => ({
  reportClientError: (...args: unknown[]) => reportClientError(...args),
}));

type FakeChannel = {
  topic: string;
  subscribed: boolean;
  removed: boolean;
  onCallsBeforeSubscribe: number;
  onCallsAfterSubscribe: number;
  on: (...args: unknown[]) => FakeChannel;
  subscribe: (cb?: (s: string) => void) => FakeChannel;
};

const created: FakeChannel[] = [];

vi.mock("@/integrations/supabase/client", () => {
  function makeChannel(topic: string): FakeChannel {
    const ch: FakeChannel = {
      topic,
      subscribed: false,
      removed: false,
      onCallsBeforeSubscribe: 0,
      onCallsAfterSubscribe: 0,
      on(..._args) {
        if (ch.subscribed) ch.onCallsAfterSubscribe++;
        else ch.onCallsBeforeSubscribe++;
        return ch;
      },
      subscribe(cb) {
        ch.subscribed = true;
        cb?.("SUBSCRIBED");
        return ch;
      },
    };
    return ch;
  }
  const channelsRegistry: FakeChannel[] = [];
  return {
    supabase: {
      auth: {
        getSession: async () => ({ data: { session: null }, error: null }),
        getUser: async () => ({ data: { user: null }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      },
      from: () => ({
        select: () => ({
          eq: () => ({ is: () => Promise.resolve({ count: 0 }) }),
        }),
      }),
      channel: (topic: string) => {
        const ch = makeChannel(topic);
        created.push(ch);
        channelsRegistry.push(ch);
        return ch;
      },
      getChannels: () => channelsRegistry.filter((c) => !c.removed),
      removeChannel: (ch: FakeChannel) => {
        ch.removed = true;
        const i = channelsRegistry.indexOf(ch);
        if (i >= 0) channelsRegistry.splice(i, 1);
        return Promise.resolve("ok");
      },
    },
  };
});

import { useUnreadNotifications } from "@/hooks/use-unread-notifications";
import { __hubRegistryForTests } from "@/integrations/supabase/user-realtime-hub";

beforeEach(() => {
  created.length = 0;
  reportClientError.mockReset();
});

describe("useUnreadNotifications under StrictMode", () => {
  it("N mounts share ONE hub channel; callbacks never land after subscribe", async () => {
    const { unmount } = renderHook(() => useUnreadNotifications(), {
      wrapper: ({ children }) => <StrictMode>{children}</StrictMode>,
    });
    // Simulate the StrictMode double-mount explicitly (happy-dom +
    // production React build under vitest doesn't always double-invoke
    // effects, so we force a second mount to prove the invariant holds
    // across overlapping mount cycles).
    const second = renderHook(() => useUnreadNotifications(), {
      wrapper: ({ children }) => <StrictMode>{children}</StrictMode>,
    });

    // NEW invariant: the shared hub creates exactly ONE channel for the
    // user, no matter how many mounts consume it. This is the fix for the
    // reconnect-storm (per-mount channels closing/reopening together).
    expect(created.length).toBe(1);
    expect(__hubRegistryForTests().size).toBe(1);

    const ch = created[0];
    // The critical invariant: every .on() happened BEFORE .subscribe() on
    // the channel. Zero "after subscribe" calls means the original error
    // message can no longer be produced.
    expect(ch.onCallsAfterSubscribe).toBe(0);
    expect(ch.onCallsBeforeSubscribe).toBeGreaterThan(0);
    expect(ch.subscribed).toBe(true);

    // First unmount does NOT remove the shared channel — second consumer
    // still holds it.
    unmount();
    expect(ch.removed).toBe(false);
    expect(__hubRegistryForTests().size).toBe(1);

    // After the LAST consumer unmounts, the channel is removed.
    second.unmount();
    expect(ch.removed).toBe(true);
    expect(__hubRegistryForTests().size).toBe(0);

    // Subscribe-guard never fired (no duplicate-topic collision).
    expect(reportClientError).not.toHaveBeenCalled();
  });
});
