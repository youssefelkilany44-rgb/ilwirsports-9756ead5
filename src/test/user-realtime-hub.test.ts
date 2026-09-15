/**
 * The user realtime hub contract:
 *   1. Acquiring from N consumers creates exactly ONE channel.
 *   2. The single channel subscribes to BOTH notification tables with the
 *      user filter (one canonical subscription — no duplicate channels).
 *   3. Events fan out to every registered listener.
 *   4. release() is ref-counted: the channel survives until the last
 *      consumer releases.
 *   5. resync replaces the channel (used by the backoff owner) and keeps
 *      every listener attached.
 *   6. Deterministic topic: re-acquire after teardown reuses the same topic
 *      (no random suffix → no channel proliferation across remounts).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

type Cb = (status: string, err?: unknown) => void;
type FakeChannel = {
  topic: string;
  removed: boolean;
  bindings: Array<{ event: string; table: string; filter?: string; callback: (payload: any) => void }>;
  subscribeCallback: Cb | null;
  on(_type: string, cfg: { event: string; table: string; filter?: string }, _fn: unknown): FakeChannel;
  subscribe(cb?: Cb): FakeChannel;
};

const created: FakeChannel[] = [];

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    channel: (topic: string): FakeChannel => {
      const ch: FakeChannel = {
        topic,
        removed: false,
        bindings: [],
        subscribeCallback: null,
        on(_type, cfg, _fn) {
          ch.bindings.push({ event: cfg.event, table: cfg.table, filter: cfg.filter, callback: _fn as (payload: any) => void });
          return ch;
        },
        subscribe(cb) {
          ch.subscribeCallback = cb ?? null;
          return ch;
        },
      };
      created.push(ch);
      return ch;
    },
    removeChannel: (ch: FakeChannel) => {
      ch.removed = true;
      ch.subscribeCallback?.("CLOSED");
      for (const binding of ch.bindings) binding.callback({ old: {}, new: {} });
      return Promise.resolve("ok");
    },
  },
}));

import {
  acquireUserRealtimeHub,
  resyncUserRealtimeHub,
  __hubRegistryForTests,
  __resetUserRealtimeHubsForTests,
} from "@/integrations/supabase/user-realtime-hub";

beforeEach(() => {
  created.length = 0;
  __resetUserRealtimeHubsForTests();
});

describe("userRealtimeHub", () => {
  it("N acquires create ONE channel subscribing to both tables", () => {
    const { hub: hubA } = acquireUserRealtimeHub("user-1");
    const { hub: hubB } = acquireUserRealtimeHub("user-1");
    expect(hubA).toBe(hubB);
    expect(created.length).toBe(1);

    const ch = created[0];
    // One canonical subscription set: notifications INSERT/UPDATE/DELETE and
    // notification_history INSERT/UPDATE/DELETE, all filtered to the user.
    const tables = new Set(ch.bindings.map((b) => b.table));
    expect(tables.has("notifications")).toBe(true);
    expect(tables.has("notification_history")).toBe(true);
    expect(ch.bindings.length).toBe(6);
    for (const b of ch.bindings) expect(b.filter).toBe("user_id=eq.user-1");
    // Deterministic topic — no random suffix, so remounts can't proliferate.
    expect(ch.topic).toBe("user-notif-hub:user-1");
  });

  it("ref-counts release: channel survives until the last consumer leaves", () => {
    const { release: r1 } = acquireUserRealtimeHub("user-1");
    const { release: r2 } = acquireUserRealtimeHub("user-1");
    r1();
    expect(created[0].removed).toBe(false);
    expect(__hubRegistryForTests().size).toBe(1);
    r2();
    expect(created[0].removed).toBe(true);
    expect(__hubRegistryForTests().size).toBe(0);
  });

  it("release is idempotent: double-release does not tear channel early", () => {
    const { release: r1 } = acquireUserRealtimeHub("user-1");
    const { release: r2 } = acquireUserRealtimeHub("user-1");
    r1();
    r1(); // double-release from same consumer — no-op
    expect(created[0].removed).toBe(false);
    expect(__hubRegistryForTests().size).toBe(1);
    r2();
    expect(created[0].removed).toBe(true);
    expect(__hubRegistryForTests().size).toBe(0);
  });

  it("fans events out to every listener", () => {
    const { hub } = acquireUserRealtimeHub("user-1");
    const gotA: unknown[] = [];
    const gotB: unknown[] = [];
    hub.onHistoryInsert.add((p) => gotA.push(p));
    hub.onHistoryInsert.add((p) => gotB.push(p));

    const payload = { new: { id: "n1", opened_at: null } };
    created[0].bindings.find((b) => b.table === "notification_history" && b.event === "INSERT")!.callback(payload);
    expect(gotA.length).toBe(1);
    expect(gotB.length).toBe(1);
  });

  it("resync replaces the channel and keeps listeners + deterministic topic", () => {
    const { hub } = acquireUserRealtimeHub("user-1");
    const seen: unknown[] = [];
    hub.onHistoryInsert.add((p) => seen.push(p));

    resyncUserRealtimeHub("user-1");
    // Old channel removed, exactly one new channel created, same topic.
    expect(created[0].removed).toBe(true);
    expect(created.length).toBe(2);
    expect(created[1].topic).toBe("user-notif-hub:user-1");
    expect(created[1].bindings.length).toBe(6);

    // Listeners survived the resync.
    created[1].bindings.find((b) => b.table === "notification_history" && b.event === "INSERT")!.callback({ new: { id: "n2" } });
    expect(seen.length).toBe(1);
  });

  it("ignores all old callbacks during teardown and after replacement", () => {
    const { hub, release } = acquireUserRealtimeHub("user-1");
    const listeners = [hub.onNotificationsInsert, hub.onNotificationsUpdate,
      hub.onNotificationsDelete, hub.onHistoryInsert, hub.onHistoryUpdate, hub.onHistoryDelete];
    const received = listeners.map((listeners) => {
      const listener = vi.fn();
      listeners.add(listener);
      return listener;
    });
    const status = vi.fn();
    hub.onStatus.add(status);
    const old = created[0];
    resyncUserRealtimeHub("user-1");
    old.subscribeCallback?.("CLOSED");
    old.subscribeCallback?.("SUBSCRIBED");
    old.bindings.forEach((b) => b.callback({ old: {}, new: {} }));
    expect(status).not.toHaveBeenCalled();
    received.forEach((listener) => expect(listener).not.toHaveBeenCalled());

    const current = created[1];
    current.subscribeCallback?.("SUBSCRIBED");
    current.bindings.forEach((b) => b.callback({ old: {}, new: {} }));
    expect(status).toHaveBeenCalledExactlyOnceWith("SUBSCRIBED", undefined);
    received.forEach((listener) => expect(listener).toHaveBeenCalledTimes(1));
    release();
    current.subscribeCallback?.("CLOSED");
    current.bindings.forEach((b) => b.callback({ old: {}, new: {} }));
    expect(status).toHaveBeenCalledTimes(1);
    received.forEach((listener) => expect(listener).toHaveBeenCalledTimes(1));
  });

  it("stops dispatch immediately when a listener tears down the channel", () => {
    const { hub, release } = acquireUserRealtimeHub("user-1");
    const later = vi.fn();
    hub.onHistoryInsert.add(release);
    hub.onHistoryInsert.add(later);
    created[0].bindings.find((b) => b.table === "notification_history" && b.event === "INSERT")!.callback({ new: {} });
    expect(later).not.toHaveBeenCalled();
    expect(__hubRegistryForTests().size).toBe(0);
  });

  it("does not release a replacement entry through an old hold", () => {
    const old = acquireUserRealtimeHub("user-1");
    __resetUserRealtimeHubsForTests();
    const current = acquireUserRealtimeHub("user-1");
    old.release();
    expect(created[1].removed).toBe(false);
    expect(__hubRegistryForTests().size).toBe(1);
    current.release();
  });
});
