/**
 * Regression: under React StrictMode the unread-notifications hook used to
 * call `.on('postgres_changes', ...)` on a channel that was already
 * subscribed by the previous (StrictMode-discarded) mount, surfacing as:
 *
 *   "cannot add `postgres_changes` callbacks for realtime:unread-notifs:<id>
 *    after `subscribe()`"
 *
 * The hook consumes the shared per-user realtime hub (ONE channel per user,
 * ref-counted) and — DB-load fix — keeps its two HEAD counts in ONE shared
 * react-query entry. Invariants:
 *   1. N mounts create exactly ONE channel (the shared hub)
 *   2. `.on()` is only ever called before `.subscribe()` on that channel
 *   3. cleanup removes the channel only after the LAST consumer unmounts
 *   4. no `reportClientError` is fired (no subscribe-guard collision)
 *   5. two consumers share ONE count pair; realtime events invalidate the key
 *      once (debounced), never once per consumer
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { StrictMode, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/hooks/use-user-id", () => ({ useUserId: () => "user-strict-mode" }));

const reportClientError = vi.fn();
vi.mock("@/lib/error-reporter", () => ({
  reportClientError: (...args: unknown[]) => reportClientError(...args),
}));

type Handler = (payload: any) => void;
type FakeChannel = {
  topic: string;
  subscribed: boolean;
  removed: boolean;
  onCallsBeforeSubscribe: number;
  onCallsAfterSubscribe: number;
  handlers: Array<{ table: string; event: string; fn: Handler }>;
  on: (...args: any[]) => FakeChannel;
  subscribe: (cb?: (s: string) => void) => FakeChannel;
};

const created: FakeChannel[] = [];
const statusCallbacks: Array<(status: string) => void> = [];
const counts: Record<string, number> = { notification_history: 0, notifications: 0 };
const countQuery = vi.fn((table: string) => Promise.resolve({ count: counts[table] }));

vi.mock("@/integrations/supabase/client", () => {
  function makeChannel(topic: string): FakeChannel {
    const ch: FakeChannel = {
      topic,
      subscribed: false,
      removed: false,
      onCallsBeforeSubscribe: 0,
      onCallsAfterSubscribe: 0,
      handlers: [],
      on(_type, filter, fn) {
        if (ch.subscribed) ch.onCallsAfterSubscribe++;
        else ch.onCallsBeforeSubscribe++;
        ch.handlers.push({ table: filter?.table, event: filter?.event, fn });
        return ch;
      },
      subscribe(cb) {
        ch.subscribed = true;
        if (cb) statusCallbacks.push(cb);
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
      from: (table: string) => ({
        select: () => ({
          eq: () => ({ is: () => countQuery(table) }),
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

import {
  useUnreadNotifications,
  UNREAD_INVALIDATE_DEBOUNCE_MS,
  UNREAD_NOTIFICATIONS_STALE_MS,
} from "@/hooks/use-unread-notifications";
import { __hubRegistryForTests, resyncUserRealtimeHub } from "@/integrations/supabase/user-realtime-hub";

let qc: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <StrictMode>
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  </StrictMode>
);
const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(1); });
const emit = (ch: FakeChannel, table: string, event: string, payload: unknown) =>
  ch.handlers.filter((h) => h.table === table && h.event === event).forEach((h) => h.fn(payload));

beforeEach(() => {
  vi.useFakeTimers();
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  created.length = 0;
  statusCallbacks.length = 0;
  counts.notification_history = 0;
  counts.notifications = 0;
  countQuery.mockClear();
  reportClientError.mockReset();
});
afterEach(() => {
  qc.clear();
  vi.useRealTimers();
});

describe("useUnreadNotifications — one shared count", () => {
  it("two consumers share ONE count request pair and one realtime bridge", async () => {
    counts.notification_history = 2;
    counts.notifications = 1;
    const a = renderHook(() => useUnreadNotifications(), { wrapper });
    const b = renderHook(() => useUnreadNotifications(), { wrapper });
    await flush();
    // 2 HEAD counts total (history + notifications), not 2 per consumer.
    expect(countQuery).toHaveBeenCalledTimes(2);
    expect(a.result.current.count).toBe(3);
    expect(b.result.current.count).toBe(3);
    expect(a.result.current.loaded).toBe(true);

    // A burst of realtime events → exactly one debounced recount, shared.
    counts.notifications = 0;
    const ch = created[0];
    await act(async () => {
      emit(ch, "notifications", "UPDATE", { old: { read_at: null }, new: { read_at: "now" } });
      emit(ch, "notification_history", "INSERT", { new: { opened_at: null } });
      emit(ch, "notifications", "DELETE", { old: { id: "x" } });
    });
    expect(countQuery).toHaveBeenCalledTimes(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(UNREAD_INVALIDATE_DEBOUNCE_MS + 1); });
    expect(countQuery).toHaveBeenCalledTimes(4);
    expect(a.result.current.count).toBe(2);
    expect(b.result.current.count).toBe(2);

    a.unmount();
    b.unmount();
  });

  it("does not poll and does not refetch on window focus / rerender", async () => {
    const { rerender, unmount } = renderHook(() => useUnreadNotifications(), { wrapper });
    await flush();
    expect(countQuery).toHaveBeenCalledTimes(2);
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    rerender();
    await act(async () => { await vi.advanceTimersByTimeAsync(UNREAD_NOTIFICATIONS_STALE_MS * 3); });
    expect(countQuery).toHaveBeenCalledTimes(2);
    unmount();
  });

  it("a mount inside the stale window reuses the cached count", async () => {
    const first = renderHook(() => useUnreadNotifications(), { wrapper });
    await flush();
    first.unmount();
    const second = renderHook(() => useUnreadNotifications(), { wrapper });
    await flush();
    expect(countQuery).toHaveBeenCalledTimes(2);
    second.unmount();
  });

  it("recounts once after a reconnect without creating another hub", async () => {
    const { result, unmount } = renderHook(() => useUnreadNotifications(), { wrapper });
    await flush();
    expect(result.current.count).toBe(0);
    expect(countQuery).toHaveBeenCalledTimes(2);

    // The initial SUBSCRIBED right after the seed count does not recount.
    await act(async () => { await vi.advanceTimersByTimeAsync(UNREAD_INVALIDATE_DEBOUNCE_MS + 1); });
    expect(countQuery).toHaveBeenCalledTimes(2);

    // Reconnect after a gap: exactly one recount of both sources.
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    counts.notification_history = 3;
    counts.notifications = 2;
    await act(async () => { resyncUserRealtimeHub("user-strict-mode"); });
    await act(async () => { await vi.advanceTimersByTimeAsync(UNREAD_INVALIDATE_DEBOUNCE_MS + 1); });
    expect(result.current.count).toBe(5);
    expect(countQuery).toHaveBeenCalledTimes(4);
    expect(created).toHaveLength(2);
    expect(__hubRegistryForTests().size).toBe(1);

    unmount();
    // After the last consumer leaves, hub events cost nothing.
    await act(async () => { statusCallbacks[1]?.("SUBSCRIBED"); });
    await act(async () => { await vi.advanceTimersByTimeAsync(UNREAD_INVALIDATE_DEBOUNCE_MS + 1); });
    expect(countQuery).toHaveBeenCalledTimes(4);
  });
});

describe("useUnreadNotifications under StrictMode", () => {
  it("N mounts share ONE hub channel; callbacks never land after subscribe", async () => {
    const { unmount } = renderHook(() => useUnreadNotifications(), { wrapper });
    const second = renderHook(() => useUnreadNotifications(), { wrapper });

    expect(created.length).toBe(1);
    expect(__hubRegistryForTests().size).toBe(1);

    const ch = created[0];
    expect(ch.onCallsAfterSubscribe).toBe(0);
    expect(ch.onCallsBeforeSubscribe).toBeGreaterThan(0);
    expect(ch.subscribed).toBe(true);

    unmount();
    expect(ch.removed).toBe(false);
    expect(__hubRegistryForTests().size).toBe(1);

    second.unmount();
    expect(ch.removed).toBe(true);
    expect(__hubRegistryForTests().size).toBe(0);

    expect(reportClientError).not.toHaveBeenCalled();
  });
});
