/**
 * 027 US2 (T011): live roster and lineup invalidation.
 *
 * The detail page must react to joins, leaves, status changes and lineup
 * changes without a manual refresh, and must reconcile after the channel
 * subscribes or the tab becomes visible again. Private roster state is never
 * reconstructed from a realtime payload — every handler only invalidates the
 * authoritative query.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";

const state = vi.hoisted(() => ({
  channel: vi.fn(),
  handlers: [] as Array<{ config: Record<string, unknown>; cb: (payload: unknown) => void }>,
  status: null as null | ((status: string) => void),
  stop: vi.fn(),
}));

vi.mock("@/integrations/supabase/safe-channel", () => ({
  createSafeChannel: (
    topic: string,
    configure: (ch: unknown) => void,
    onStatus?: (status: string) => void,
  ) => {
    state.channel(topic);
    const ch = {
      on: (_event: string, config: Record<string, unknown>, cb: (payload: unknown) => void) => {
        state.handlers.push({ config, cb });
        return ch;
      },
    };
    configure(ch);
    state.status = onStatus ?? null;
    return state.stop;
  },
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { channel: vi.fn(), removeChannel: vi.fn() },
}));

vi.mock("@/lib/debug/manage-session-log", () => ({
  logManageSession: vi.fn(),
}));

import { useSessionDetailRealtime } from "@/hooks/use-session-detail-realtime";

const SESSION = "11111111-1111-4111-8111-111111111111";
const ME = "22222222-2222-4222-8222-222222222222";

function mount(over: { meId?: string | null } = {}) {
  const qc = new QueryClient();
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const setData = vi.spyOn(qc, "setQueryData");
  const hook = renderHook(() =>
    useSessionDetailRealtime({
      sessionId: SESSION,
      meId: over.meId === undefined ? ME : over.meId,
      loadedSessionId: SESSION,
      isHost: true,
      qc,
    }),
  );
  return { qc, invalidate, setData, hook };
}

function handler(table: string) {
  const found = state.handlers.find((h) => h.config.table === table);
  if (!found) throw new Error(`No realtime handler for ${table}`);
  return found;
}

beforeEach(() => {
  state.handlers.length = 0;
  state.status = null;
  state.channel.mockClear();
  state.stop.mockClear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function flushInvalidations() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(100);
  });
}

describe("027 T011 participant changes", () => {
  it("listens to every participant event, not only updates", () => {
    mount();
    const participants = handler("session_participants");
    expect(participants.config.event).toBe("*");
    expect(participants.config.filter).toBe(`session_id=eq.${SESSION}`);
  });

  it("invalidates the roster for a join, a status change and a leave without reusing the payload", async () => {
    vi.useFakeTimers();
    const { invalidate, setData } = mount();
    const participants = handler("session_participants");

    for (const eventType of ["INSERT", "UPDATE", "DELETE"]) {
      invalidate.mockClear();
      setData.mockClear();
      act(() =>
        participants.cb({
          eventType,
          new: { user_id: ME, status: "joined" },
          old: { user_id: ME, status: "left" },
        }),
      );
      await flushInvalidations();
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["session", SESSION] });
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["session-lineup", SESSION] });
      expect(setData).not.toHaveBeenCalled();
    }
  });
});

describe("027 T011 lineup changes", () => {
  it("invalidates the lineup for spot claims, moves and releases", async () => {
    vi.useFakeTimers();
    const { invalidate, hook } = mount();
    const spots = handler("session_lineup_spots");
    expect(spots.config.event).toBe("*");

    invalidate.mockClear();
    act(() =>
      spots.cb({ eventType: "INSERT", new: { team_index: 0, slot_key: "GK", user_id: ME } }),
    );
    await flushInvalidations();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["session-lineup", SESSION] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["session", SESSION] });
    hook.unmount();
  });

  it("invalidates the lineup when the host changes settings", async () => {
    vi.useFakeTimers();
    const { invalidate, hook } = mount();
    const settings = handler("session_lineup_settings");

    invalidate.mockClear();
    act(() =>
      settings.cb({ eventType: "UPDATE", new: { team_count: 3, formation: "4-3-3" } }),
    );
    await flushInvalidations();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["session-lineup", SESSION] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["session", SESSION] });
    hook.unmount();
  });
});

describe("027 T011 reconciliation", () => {
  it("reconciles the public lineup for a guest without opening a private channel", () => {
    vi.useFakeTimers();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    const { invalidate, hook } = mount({ meId: null });
    try {
      invalidate.mockClear();
      act(() => vi.advanceTimersByTime(1500));
      expect(invalidate).toHaveBeenCalledWith(
        { queryKey: ["session-lineup", SESSION] },
        { cancelRefetch: false },
      );
      expect(state.channel).not.toHaveBeenCalled();
    } finally {
      hook.unmount();
      delete (document as { visibilityState?: DocumentVisibilityState }).visibilityState;
      vi.useRealTimers();
    }
  });

  it("reconciles only the scoped lineup while visible without cancelling a slow refetch", () => {
    vi.useFakeTimers();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    const { invalidate, hook } = mount();
    try {
      invalidate.mockClear();
      act(() => vi.advanceTimersByTime(1500));
      expect(invalidate).toHaveBeenCalledWith(
        { queryKey: ["session-lineup", SESSION] },
        { cancelRefetch: false },
      );
      // The full detail read records a session view; a timer must not fake views.
      expect(invalidate).not.toHaveBeenCalledWith(
        { queryKey: ["session", SESSION] },
        { cancelRefetch: false },
      );

      Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
      invalidate.mockClear();
      act(() => vi.advanceTimersByTime(3000));
      expect(invalidate).not.toHaveBeenCalled();

      hook.unmount();
      Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
      act(() => vi.advanceTimersByTime(3000));
      expect(invalidate).not.toHaveBeenCalled();
    } finally {
      hook.unmount();
      delete (document as { visibilityState?: DocumentVisibilityState }).visibilityState;
      vi.useRealTimers();
    }
  });

  it("refetches authoritative state when the channel subscribes", async () => {
    vi.useFakeTimers();
    const { invalidate, hook } = mount();
    expect(state.status).toBeTypeOf("function");

    invalidate.mockClear();
    act(() => state.status!("SUBSCRIBED"));
    await flushInvalidations();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["session", SESSION] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["session-lineup", SESSION] });
    hook.unmount();
  });

  it("refetches when the tab becomes visible again", async () => {
    vi.useFakeTimers();
    const { invalidate, hook } = mount();
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });

    invalidate.mockClear();
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await flushInvalidations();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["session", SESSION] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["session-lineup", SESSION] });
    hook.unmount();
  });

  it("removes the visibility listener and the channel on unmount", () => {
    const remove = vi.spyOn(document, "removeEventListener");
    const { hook } = mount();
    hook.unmount();
    expect(state.stop).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
    remove.mockRestore();
  });
});

describe("027 T011 denied viewer", () => {
  it("opens no channel without a signed-in viewer", () => {
    const { hook } = mount({ meId: null });
    expect(state.channel).not.toHaveBeenCalled();
    expect(state.handlers).toHaveLength(0);
    hook.unmount();
    expect(state.stop).not.toHaveBeenCalled();
  });
});
