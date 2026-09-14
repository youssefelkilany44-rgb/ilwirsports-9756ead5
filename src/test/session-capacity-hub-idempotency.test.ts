/**
 * Regression test — `subscribeSessionCapacity` must be idempotent.
 *
 * The hub is shared: every mounted card for a session rides ONE channel, and the
 * channel is torn down when the ref count reaches zero. Before the `released`
 * latch, calling the returned unsubscribe function twice decremented the count
 * twice, so a double-release could delete the entry and close the channel while
 * other cards for the same session were still subscribed — silently killing
 * capacity updates for every card except the one that double-released.
 *
 * `SmartSessionCard` and `PremiumSessionCard` both depend on this now.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

type FakeChannel = {
  name: string;
  removed: boolean;
  on: (...a: any[]) => FakeChannel;
  subscribe: (cb: (status: string) => void) => FakeChannel;
};

const channels: FakeChannel[] = [];

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    channel: (name: string) => {
      const ch: FakeChannel = {
        name,
        removed: false,
        on(..._a: any[]) {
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
  },
}));

import {
  subscribeSessionCapacity,
  __sessionCapacityHubForTests,
  __resetSessionCapacityHubForTests,
} from "@/integrations/supabase/session-capacity-hub";

beforeEach(() => {
  __resetSessionCapacityHubForTests();
  channels.length = 0;
});

describe("session capacity hub › ref-counted release", () => {
  it("shares ONE channel across several cards for the same session", () => {
    const a = subscribeSessionCapacity("s1", () => {}, () => {});
    const b = subscribeSessionCapacity("s1", () => {}, () => {});

    expect(channels).toHaveLength(1);
    expect(__sessionCapacityHubForTests().refs("s1")).toBe(2);

    a();
    b();
  });

  it("keeps the channel open while another subscriber still holds it", () => {
    const a = subscribeSessionCapacity("s1", () => {}, () => {});
    const b = subscribeSessionCapacity("s1", () => {}, () => {});

    a();
    expect(channels[0].removed).toBe(false);
    expect(__sessionCapacityHubForTests().refs("s1")).toBe(1);

    b();
    expect(channels[0].removed).toBe(true);
  });

  it("tolerates a DOUBLE release without killing the other subscriber", () => {
    const a = subscribeSessionCapacity("s1", () => {}, () => {});
    const b = subscribeSessionCapacity("s1", () => {}, () => {});

    a();
    a(); // must be a no-op, not a second decrement

    expect(__sessionCapacityHubForTests().refs("s1")).toBe(1);
    expect(channels[0].removed).toBe(false);

    b();
    expect(channels[0].removed).toBe(true);
  });

  it("does not over-merge distinct sessions", () => {
    const a = subscribeSessionCapacity("s1", () => {}, () => {});
    const b = subscribeSessionCapacity("s2", () => {}, () => {});

    expect(channels).toHaveLength(2);
    a();
    b();
  });
});
