/**
 * Verifies the shared session-capacity realtime manager:
 *  - postgres_changes handler is registered exactly once per channel.
 *  - Multiple subscribers reuse the same channel (refcounted).
 *  - Channel is removed only after the last subscriber unsubscribes.
 *  - Late subscribers receive the last known status immediately.
 *  - Rapid mount/unmount of many subscribers leaves no leaks.
 */
import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";

let onCalls = 0;
let subscribeCalls = 0;
let removeCalls = 0;
let lastSubscribeCb: ((status: string) => void) | null = null;
let lastChangeCb: (() => void) | null = null;
const createdChannels: any[] = [];

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    channel: (_topic: string) => {
      const ch: any = {
        topic: _topic,
        on: (_evt: string, _cfg: any, cb: () => void) => {
          onCalls += 1;
          lastChangeCb = cb;
          return ch;
        },
        subscribe: (cb: (status: string) => void) => {
          subscribeCalls += 1;
          lastSubscribeCb = cb;
          return ch;
        },
      };
      createdChannels.push(ch);
      return ch;
    },
    removeChannel: () => {
      removeCalls += 1;
    },
  },
}));

import {
  subscribeSessionCapacity,
  __resetSessionCapacityRegistryForTests,
} from "@/lib/session-capacity-realtime";

beforeEach(() => {
  onCalls = 0;
  subscribeCalls = 0;
  removeCalls = 0;
  lastSubscribeCb = null;
  lastChangeCb = null;
  createdChannels.length = 0;
  __resetSessionCapacityRegistryForTests();
});

afterEach(() => {
  __resetSessionCapacityRegistryForTests();
});

describe("session-capacity-realtime manager", () => {
  it("registers postgres_changes exactly once and reuses the channel across subscribers", () => {
    const a = vi.fn();
    const b = vi.fn();
    const c = vi.fn();

    const u1 = subscribeSessionCapacity("sess-1", { onChange: a });
    const u2 = subscribeSessionCapacity("sess-1", { onChange: b });
    const u3 = subscribeSessionCapacity("sess-1", { onChange: c });

    expect(onCalls).toBe(1);
    expect(subscribeCalls).toBe(1);
    expect(createdChannels.length).toBe(1);

    // One change event should fan out to every subscriber.
    lastChangeCb!();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    expect(c).toHaveBeenCalledTimes(1);

    u1();
    u2();
    expect(removeCalls).toBe(0); // last subscriber still attached

    u3();
    expect(removeCalls).toBe(1); // torn down only after last unsub
  });

  it("creates a new channel for a different session", () => {
    const u1 = subscribeSessionCapacity("sess-A", { onChange: vi.fn() });
    const u2 = subscribeSessionCapacity("sess-B", { onChange: vi.fn() });

    expect(createdChannels.length).toBe(2);
    expect(onCalls).toBe(2);
    expect(subscribeCalls).toBe(2);

    u1();
    expect(removeCalls).toBe(1);
    u2();
    expect(removeCalls).toBe(2);
  });

  it("replays the last known status to late subscribers", () => {
    const firstStatus = vi.fn();
    subscribeSessionCapacity("sess-2", { onChange: vi.fn(), onStatus: firstStatus });

    // Channel goes live.
    lastSubscribeCb!("SUBSCRIBED");
    expect(firstStatus).toHaveBeenCalledWith("live", undefined);

    // A new subscriber attaches after the channel is already live and must
    // receive the current status synchronously, without waiting for another
    // realtime status event.
    const lateStatus = vi.fn();
    subscribeSessionCapacity("sess-2", { onChange: vi.fn(), onStatus: lateStatus });
    expect(lateStatus).toHaveBeenCalledWith("live", undefined);
  });

  it("does not leak listeners after rapid mount/unmount cycles for the same session", () => {
    const fns: Array<() => void> = [];
    // Mount 10 subscribers and tear down 9 of them quickly.
    for (let i = 0; i < 10; i++) {
      const fn = vi.fn();
      fns.push(subscribeSessionCapacity("sess-3", { onChange: fn }));
    }
    expect(onCalls).toBe(1);
    expect(subscribeCalls).toBe(1);

    for (let i = 0; i < 9; i++) fns[i]();
    expect(removeCalls).toBe(0);

    // The surviving subscriber still receives change events.
    const survivor = vi.fn();
    const u = subscribeSessionCapacity("sess-3", { onChange: survivor });
    lastChangeCb!();
    expect(survivor).toHaveBeenCalledTimes(1);

    // Tear down the rest — channel must close exactly once.
    fns[9]();
    u();
    expect(removeCalls).toBe(1);
  });

  it("does not deliver change events to unsubscribed listeners (no stale fan-out)", () => {
    const stale = vi.fn();
    const fresh = vi.fn();
    const u1 = subscribeSessionCapacity("sess-4", { onChange: stale });
    subscribeSessionCapacity("sess-4", { onChange: fresh });

    u1(); // unsubscribe stale
    lastChangeCb!();

    expect(stale).not.toHaveBeenCalled();
    expect(fresh).toHaveBeenCalledTimes(1);
  });

  it("re-creates the channel after full teardown (refCount resets cleanly)", () => {
    const u1 = subscribeSessionCapacity("sess-5", { onChange: vi.fn() });
    u1();
    expect(removeCalls).toBe(1);

    const u2 = subscribeSessionCapacity("sess-5", { onChange: vi.fn() });
    expect(createdChannels.length).toBe(2);
    expect(onCalls).toBe(2); // each fresh channel registers its own handler once
    expect(subscribeCalls).toBe(2);
    u2();
    expect(removeCalls).toBe(2);
  });
});
