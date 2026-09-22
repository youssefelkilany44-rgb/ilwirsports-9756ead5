import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Defect F — manual Refresh rebuilt the realtime channel onto the DYING
 * channel object and the card silently stopped receiving updates.
 *
 * Root cause (installed client source): realtime-js `channel(topic)`
 * returns the EXISTING channel while it is still listed, and
 * `removeChannel` only teardowns after the async unsubscribe round-trip.
 * The old hub called removeChannel(old) then synchronously recreated with
 * the same topic: the recreate got the leaving channel, bound a duplicate
 * listener onto it, and subscribed a channel that never reaches SUBSCRIBED.
 *
 * The mock below reproduces those exact client semantics
 * (reuse-while-listed + async removal with a delay); the matrix pins mount /
 * live / refresh / remount with a single live channel per session, and
 * proves events keep flowing after a refresh issued mid-teardown.
 */

type FakeChannel = {
  topic: string;
  bindings: Array<() => void>;
  removed: boolean;
};

const liveChannels: FakeChannel[] = [];
const REMOVAL_MS = 20;

function wiredChannel(topic: string): FakeChannel {
  const ch: FakeChannel = { topic, bindings: [], removed: false };
  (ch as unknown as Record<string, unknown>).on = vi.fn(
    (_event: string, _filter: unknown, cb: () => void) => {
      ch.bindings.push(cb);
      return ch;
    },
  );
  (ch as unknown as Record<string, unknown>).subscribe = vi.fn(
    (cb: (status: string) => void) => {
      if (ch.removed) queueMicrotask(() => cb("CLOSED"));
      else queueMicrotask(() => (ch.removed ? cb("CLOSED") : cb("SUBSCRIBED")));
      return ch;
    },
  );
  return ch;
}

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    channel: vi.fn((topic: string) => {
      const existing = liveChannels.find(
        (c) => c.topic === `realtime:${topic}` && !c.removed,
      );
      if (existing) return existing as never;
      const ch = wiredChannel(`realtime:${topic}`);
      liveChannels.push(ch);
      return ch as never;
    }),
    removeChannel: vi.fn(async (ch: FakeChannel) => {
      await new Promise((r) => setTimeout(r, REMOVAL_MS));
      ch.removed = true;
      const i = liveChannels.indexOf(ch);
      if (i >= 0) liveChannels.splice(i, 1);
      return "ok" as never;
    }),
  },
}));

import {
  subscribeSessionCapacity,
  reconnectSessionCapacity,
  __resetSessionCapacityHubForTests,
  __sessionCapacityHubForTests,
} from "@/integrations/supabase/session-capacity-hub";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const settle = () => sleep(REMOVAL_MS * 4);
const liveNow = () => liveChannels.filter((c) => !c.removed).length;

function fireAll() {
  for (const ch of [...liveChannels]) {
    if (!ch.removed) for (const b of [...ch.bindings]) b();
  }
}

describe("session capacity hub — one live channel, refresh never kills it", () => {
  beforeEach(() => {
    __resetSessionCapacityHubForTests();
    liveChannels.length = 0;
  });

  it("mount → live event → second live event all reach the card", async () => {
    const seen: string[] = [];
    const statuses: string[] = [];
    const unsub = subscribeSessionCapacity(
      "s1",
      () => seen.push("change"),
      (s) => statuses.push(s),
    );
    await sleep(10);
    fireAll();
    fireAll();
    expect(seen).toEqual(["change", "change"]);
    expect(statuses).toContain("live");
    expect(liveNow()).toBe(1);
    expect(__sessionCapacityHubForTests().refs("s1")).toBe(1);
    unsub();
  });

  it("manual refresh keeps one live channel and events keep flowing", async () => {
    const seen: string[] = [];
    const statuses: string[] = [];
    const unsub = subscribeSessionCapacity(
      "s2",
      () => seen.push("change"),
      (s) => statuses.push(s),
    );
    await sleep(10);
    fireAll();
    expect(seen).toEqual(["change"]);

    // Manual Refresh: recycle the shared channel, then IMMEDIATELY fire —
    // the replacement is still attaching while the old one tears down.
    reconnectSessionCapacity("s2");
    await settle();
    fireAll();
    expect(seen).toEqual(["change", "change"]);
    expect(liveNow()).toBe(1);
    expect(statuses).toContain("live");
    // No duplicate bindings on the replacement (no channel proliferation).
    expect(liveChannels.filter((c) => !c.removed)[0]?.bindings.length).toBe(1);
    unsub();
    await settle();
    expect(liveNow()).toBe(0);
  });

  it("refresh issued twice in a row still lands exactly one live channel", async () => {
    const seen: string[] = [];
    const unsub = subscribeSessionCapacity("s5", () => seen.push("change"), () => {});
    await sleep(10);
    reconnectSessionCapacity("s5");
    reconnectSessionCapacity("s5");
    await settle();
    fireAll();
    expect(seen).toEqual(["change"]);
    expect(liveNow()).toBe(1);
    unsub();
  });

  it("unmount → remount leaves no leaked channel and stays live", async () => {
    const seen: string[] = [];
    const u1 = subscribeSessionCapacity("s3", () => seen.push("a"), () => {});
    await sleep(10);
    u1();
    await settle();
    expect(liveNow()).toBe(0);
    const u2 = subscribeSessionCapacity("s3", () => seen.push("b"), () => {});
    await settle();
    fireAll();
    expect(seen).toContain("b");
    expect(liveNow()).toBe(1);
    u2();
  });

  it("two cards share one channel; last unmount tears it down", async () => {
    const a: string[] = [];
    const b: string[] = [];
    const u1 = subscribeSessionCapacity("s4", () => a.push("x"), () => {});
    const u2 = subscribeSessionCapacity("s4", () => b.push("x"), () => {});
    await settle();
    expect(liveNow()).toBe(1);
    fireAll();
    expect(a).toEqual(["x"]);
    expect(b).toEqual(["x"]);
    u1();
    await sleep(10);
    fireAll();
    expect(b).toEqual(["x", "x"]);
    u2();
    await settle();
    expect(liveNow()).toBe(0);
  });
});
