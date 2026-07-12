/**
 * Regression: under React StrictMode the unread-notifications hook used to
 * call `.on('postgres_changes', ...)` on a channel that was already
 * subscribed by the previous (StrictMode-discarded) mount, surfacing as:
 *
 *   "cannot add `postgres_changes` callbacks for realtime:unread-notifs:<id>
 *    after `subscribe()`"
 *
 * The hook now mints a unique channel topic per effect-run and tracks the
 * exact channel instance for cleanup. This test renders the hook under
 * `<StrictMode>` (forcing the double mount/unmount/mount cycle) and asserts:
 *   1. each effect run creates a distinct channel
 *   2. `.on()` is only ever called before `.subscribe()` on the same channel
 *   3. cleanup removes the exact channel instance it created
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

beforeEach(() => {
  created.length = 0;
  reportClientError.mockReset();
});

describe("useUnreadNotifications under StrictMode", () => {
  it("never triggers callback-after-subscribe and removes the exact channel instance", async () => {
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

    expect(created.length).toBeGreaterThanOrEqual(2);
    const topics = new Set(created.map((c) => c.topic));
    expect(topics.size).toBe(created.length);

    // The critical invariant: every .on() happened BEFORE .subscribe() on
    // its own channel. Zero "after subscribe" calls means the original
    // error message can no longer be produced.
    for (const ch of created) {
      expect(ch.onCallsAfterSubscribe).toBe(0);
      expect(ch.onCallsBeforeSubscribe).toBeGreaterThan(0);
      expect(ch.subscribed).toBe(true);
    }

    // After full unmount of both hook instances, all channels are removed.
    unmount();
    second.unmount();
    for (const ch of created) expect(ch.removed).toBe(true);

    // Subscribe-guard never fired (no duplicate-topic collision).
    expect(reportClientError).not.toHaveBeenCalled();
  });
});
