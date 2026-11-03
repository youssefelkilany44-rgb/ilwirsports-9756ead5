// @vitest-environment happy-dom

/**
 * Spec 028 packet B: session realtime cache repair.
 *
 * Realtime payloads are invalidation signals only. Participant payment data
 * stays in its authorized server query and never enters the public lineup
 * cache or the session detail cache through a channel callback.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const state = vi.hoisted(() => ({
  channel: vi.fn(),
  handlers: [] as Array<{
    config: Record<string, unknown>;
    cb: (payload: unknown) => void;
  }>,
  status: null as null | ((status: string) => void),
  stop: vi.fn(),
}));

vi.mock("@/integrations/supabase/safe-channel", () => ({
  createSafeChannel: (
    topic: string,
    configure: (channel: unknown) => void,
    onStatus?: (status: string) => void,
  ) => {
    state.channel(topic);
    const channel = {
      on: (_event: string, config: Record<string, unknown>, cb: (payload: unknown) => void) => {
        state.handlers.push({ config, cb });
        return channel;
      },
    };
    configure(channel);
    state.status = onStatus ?? null;
    return state.stop;
  },
}));

vi.mock("@/lib/debug/manage-session-log", () => ({
  logManageSession: vi.fn(),
}));

import { useSessionDetailRealtime } from "@/hooks/use-session-detail-realtime";

const SESSION = "11111111-1111-4111-8111-111111111111";
const ME = "22222222-2222-4222-8222-222222222222";
const PEER = "33333333-3333-4333-8333-333333333333";

function mount(over: { meId?: string | null; isHost?: boolean } = {}) {
  const qc = new QueryClient();
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  const setData = vi.spyOn(qc, "setQueryData");
  const hook = renderHook(() =>
    useSessionDetailRealtime({
      sessionId: SESSION,
      meId: over.meId === undefined ? ME : over.meId,
      loadedSessionId: SESSION,
      isHost: over.isHost ?? false,
      qc,
    }),
  );
  return { qc, invalidate, setData, hook };
}

function handler(table: string) {
  const found = state.handlers.find((entry) => entry.config.table === table);
  if (!found) throw new Error(`No realtime handler for ${table}`);
  return found;
}

async function flushCoalescedInvalidations() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(100);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  state.handlers.length = 0;
  state.status = null;
  state.channel.mockClear();
  state.stop.mockClear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("028 packet B session detail realtime", () => {
  it("handles participant INSERT, UPDATE, and DELETE events", async () => {
    const { invalidate, setData, hook } = mount();
    const participants = handler("session_participants");
    expect(participants.config.event).toBe("*");

    act(() => {
      for (const eventType of ["INSERT", "UPDATE", "DELETE"]) {
        participants.cb({
          eventType,
          new: { user_id: PEER, status: "joined" },
          old: { user_id: PEER, status: "left" },
        });
      }
    });
    await flushCoalescedInvalidations();

    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual(
      expect.arrayContaining([
        ["session", SESSION],
        ["session-lineup", SESSION],
        ["attendance-pass", SESSION],
      ]),
    );
    expect(setData).not.toHaveBeenCalled();
    hook.unmount();
  });

  it("patches the active actor-scoped session cache without refetching it", async () => {
    const { qc, invalidate, hook } = mount();
    const detailKey = ["session", SESSION, ME] as const;
    const otherActorKey = ["session", SESSION, PEER] as const;
    const legacyKey = ["session", SESSION] as const;
    qc.setQueryData(detailKey, {
      session: {
        id: SESSION,
        title: "Before",
        joins_locked: false,
        venue_name: "Community Court",
      },
    });
    qc.setQueryData(otherActorKey, {
      session: { id: SESSION, title: "Other actor", joins_locked: false },
    });
    qc.setQueryData(legacyKey, {
      session: {
        id: SESSION,
        title: "Legacy",
        joins_locked: false,
        venue_name: "Legacy Court",
      },
    });
    invalidate.mockClear();

    act(() =>
      handler("sessions").cb({
        eventType: "UPDATE",
        new: { id: SESSION, title: "After", joins_locked: true },
      }),
    );
    await flushCoalescedInvalidations();

    expect(qc.getQueryData(detailKey)).toEqual({
      session: {
        id: SESSION,
        title: "After",
        joins_locked: true,
        venue_name: "Community Court",
      },
    });
    expect(qc.getQueryData(otherActorKey)).toEqual({
      session: { id: SESSION, title: "Other actor", joins_locked: false },
    });
    expect(qc.getQueryData(legacyKey)).toEqual({
      session: {
        id: SESSION,
        title: "After",
        joins_locked: true,
        venue_name: "Legacy Court",
      },
    });
    expect(invalidate.mock.calls.some(([filters]) => filters?.queryKey?.[0] === "session")).toBe(
      false,
    );
    hook.unmount();
  });

  it("does not create session cache entries when no matching entry exists", () => {
    const { qc, hook } = mount();

    act(() =>
      handler("sessions").cb({
        eventType: "UPDATE",
        new: { id: SESSION, title: "Updated" },
      }),
    );

    expect(qc.getQueryState(["session", SESSION, ME])).toBeUndefined();
    expect(qc.getQueryState(["session", SESSION])).toBeUndefined();
    hook.unmount();
  });

  it("refreshes only the viewer-scoped lineup projection for a peer payment event", async () => {
    const { qc, invalidate, setData, hook } = mount();
    qc.setQueryData(["session", SESSION], { session: { title: "Session" } });
    qc.setQueryData(["session-lineup", SESSION, ME], { kind: "member", view: { spots: [] } });
    qc.setQueryData(["attendance-pass", SESSION], { code: "private-pass" });
    invalidate.mockClear();
    setData.mockClear();

    act(() =>
      handler("participant_payments").cb({
        eventType: "UPDATE",
        new: {
          user_id: PEER,
          status: "approved",
          receipt_path: "private/peer-receipt.png",
          receipt_ocr: { receiver_account: "private-value" },
        },
      }),
    );
    await flushCoalescedInvalidations();

    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([
      ["session-lineup", SESSION],
    ]);
    expect(qc.getQueryState(["session-lineup", SESSION, ME])?.isInvalidated).toBe(true);
    expect(qc.getQueryState(["session", SESSION])?.isInvalidated).toBe(false);
    expect(qc.getQueryState(["attendance-pass", SESSION])?.isInvalidated).toBe(false);
    expect(setData).not.toHaveBeenCalled();
    expect(qc.getQueryData(["session-lineup", SESSION, ME])).toEqual({
      kind: "member",
      view: { spots: [] },
    });
    hook.unmount();
  });

  it("ignores a session UPDATE payload that identifies another session", () => {
    const { qc, hook } = mount();
    const detailKey = ["session", SESSION, ME] as const;
    const before = { session: { id: SESSION, title: "Current" } };
    qc.setQueryData(detailKey, before);

    act(() =>
      handler("sessions").cb({
        eventType: "UPDATE",
        new: { id: PEER, title: "Foreign session payload" },
      }),
    );

    expect(qc.getQueryData(detailKey)).toEqual(before);
    hook.unmount();
  });

  it("refreshes the required self-payment, host-payment, and lineup keys", async () => {
    const self = mount();
    act(() =>
      handler("participant_payments").cb({
        eventType: "UPDATE",
        new: { user_id: ME, status: "approved" },
      }),
    );
    await flushCoalescedInvalidations();
    expect(self.invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual(
      expect.arrayContaining([
        ["session", SESSION],
        ["session-lineup", SESSION],
        ["attendance-pass", SESSION],
      ]),
    );
    self.hook.unmount();

    state.handlers.length = 0;
    const host = mount({ isHost: true });
    act(() =>
      handler("participant_payments").cb({
        eventType: "UPDATE",
        new: { user_id: PEER, status: "approved" },
      }),
    );
    await flushCoalescedInvalidations();
    expect(host.invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual(
      expect.arrayContaining([
        ["session", SESSION],
        ["session-lineup", SESSION],
        ["attendance-pass", SESSION],
      ]),
    );
    host.hook.unmount();
  });

  it("recognizes a deleted own payment when Realtime sends an empty new row", async () => {
    const { invalidate, hook } = mount();
    act(() => handler("participant_payments").cb({
      eventType: "DELETE",
      new: {},
      old: { user_id: ME },
    }));
    await flushCoalescedInvalidations();
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual(
      expect.arrayContaining([["session-lineup", SESSION], ["attendance-pass", SESSION]]),
    );
    hook.unmount();
  });

  it("does not refetch session or attendance for a payment DELETE with no affected user", async () => {
    const { qc, invalidate, setData, hook } = mount();
    const sessionKey = ["session", SESSION, ME] as const;
    const sessionValue = { session: { id: SESSION, title: "Session" } };
    const attendanceKey = ["attendance-pass", SESSION] as const;
    qc.setQueryData(sessionKey, sessionValue);
    qc.setQueryData(attendanceKey, { code: "private-pass" });
    invalidate.mockClear();
    setData.mockClear();

    act(() =>
      handler("participant_payments").cb({
        eventType: "DELETE",
        new: {},
        old: { id: "44444444-4444-4444-8444-444444444444" },
      }),
    );
    await flushCoalescedInvalidations();

    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([
      ["session-lineup", SESSION],
    ]);
    expect(qc.getQueryState(sessionKey)?.isInvalidated).toBe(false);
    expect(qc.getQueryState(attendanceKey)?.isInvalidated).toBe(false);
    expect(qc.getQueryData(sessionKey)).toEqual(sessionValue);
    expect(setData).not.toHaveBeenCalled();
    hook.unmount();
  });

  it("does not let host privileges turn an unidentified payment DELETE into a session refetch", async () => {
    const { invalidate, hook } = mount({ isHost: true });

    act(() =>
      handler("participant_payments").cb({
        eventType: "DELETE",
        new: {},
        old: { id: "55555555-5555-4555-8555-555555555555" },
      }),
    );
    await flushCoalescedInvalidations();

    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual([
      ["session-lineup", SESSION],
    ]);
    hook.unmount();
  });

  it("coalesces event storms per query key without dropping any required key", async () => {
    const { invalidate, hook } = mount();
    const participants = handler("session_participants");
    const spots = handler("session_lineup_spots");
    const settings = handler("session_lineup_settings");

    act(() =>
      participants.cb({ eventType: "UPDATE", new: { user_id: PEER, status: "joined" } }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60);
    });
    act(() =>
      participants.cb({ eventType: "UPDATE", new: { user_id: PEER, status: "joined" } }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60);
    });
    expect(invalidate).not.toHaveBeenCalled();

    act(() => {
      spots.cb({ eventType: "INSERT", new: { session_id: SESSION, user_id: PEER } });
      settings.cb({ eventType: "UPDATE", new: { session_id: SESSION, team_count: 3 } });
    });
    await flushCoalescedInvalidations();

    const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey);
    expect(keys.filter((key) => key?.[0] === "session")).toHaveLength(1);
    expect(keys.filter((key) => key?.[0] === "session-lineup")).toHaveLength(1);
    expect(keys.filter((key) => key?.[0] === "attendance-pass")).toHaveLength(1);
    hook.unmount();
  });

  it("refreshes during a sustained stream rather than waiting forever for silence", async () => {
    const { invalidate, hook } = mount();
    const participants = handler("session_participants");
    act(() => participants.cb({ eventType: "UPDATE" }));
    for (let i = 0; i < 6; i += 1) {
      await act(async () => { await vi.advanceTimersByTimeAsync(80); });
      act(() => participants.cb({ eventType: "UPDATE" }));
    }
    await act(async () => { await vi.advanceTimersByTimeAsync(20); });
    expect(invalidate.mock.calls.some(([filters]) => filters?.queryKey?.[0] === "session-lineup")).toBe(true);
    hook.unmount();
  });

  it("flushes sustained events by a bounded maximum wait", async () => {
    const { invalidate, hook } = mount();
    const participants = handler("session_participants");

    act(() =>
      participants.cb({ eventType: "UPDATE", new: { user_id: PEER, status: "joined" } }),
    );
    for (let index = 0; index < 6; index += 1) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(80);
      });
      act(() =>
        participants.cb({ eventType: "UPDATE", new: { user_id: PEER, status: "joined" } }),
      );
    }
    expect(invalidate).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20);
    });
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual(
      expect.arrayContaining([
        ["session", SESSION],
        ["session-lineup", SESSION],
        ["attendance-pass", SESSION],
      ]),
    );
    hook.unmount();
  });
});

function subscriptionFor(source: string, table: string, from = 0) {
  const tableIndex = source.indexOf(`table: "${table}"`, from);
  if (tableIndex < 0) throw new Error(`No ${table} subscription in source`);
  const start = source.lastIndexOf(".on(", tableIndex);
  const next = source.indexOf(".on(", tableIndex + 1);
  return source.slice(start, next < 0 ? undefined : next);
}

describe("028 packet B route realtime wiring", () => {
  const paymentsSource = readFileSync(
    resolve(__dirname, "../routes/sessions_.$sessionId.payments.tsx"),
    "utf8",
  );
  const hostSource = readFileSync(
    resolve(__dirname, "../routes/sessions_.$sessionId.host.tsx"),
    "utf8",
  );

  it("invalidates both payment and joined-participant queries on payment events", () => {
    const channelStart = paymentsSource.indexOf("payments-console-${sessionId}");
    expect(channelStart).toBeGreaterThanOrEqual(0);
    const paymentChange = subscriptionFor(paymentsSource, "participant_payments", channelStart);

    expect(paymentsSource).toContain(
      'const queryKey = ["session-payments", sessionId];',
    );
    expect(paymentsSource).toContain(
      'const joinedParticipantsQueryKey = ["session-joined-participants", sessionId] as const;',
    );
    expect(paymentsSource).toContain("queryKey: joinedParticipantsQueryKey");
    expect(paymentChange).toContain("invalidateSoon(queryKey)");
    expect(paymentChange).toContain("invalidateSoon(joinedParticipantsQueryKey)");
  });

  it("subscribes the payments console to participant changes and refreshes both lists", () => {
    const channelStart = paymentsSource.indexOf("payments-console-${sessionId}");
    const change = subscriptionFor(paymentsSource, "session_participants", channelStart);
    expect(change).toContain('event: "*"');
    expect(change).toContain("invalidateSoon(queryKey)");
    expect(change).toContain("invalidateSoon(joinedParticipantsQueryKey)");
  });

  it("refreshes both payment-console lists for participant INSERT, UPDATE, and DELETE events", () => {
    const channelStart = paymentsSource.indexOf("payments-console-${sessionId}");
    expect(channelStart).toBeGreaterThanOrEqual(0);
    const participantChange = subscriptionFor(paymentsSource, "session_participants", channelStart);

    expect(participantChange).toContain('event: "*"');
    expect(participantChange).toContain("invalidateSoon(queryKey)");
    expect(participantChange).toContain("invalidateSoon(joinedParticipantsQueryKey)");
  });

  it("subscribes the host dashboard to lineup spot and settings changes", () => {
    const channelStart = hostSource.indexOf("host-dash:${sessionId}");
    expect(channelStart).toBeGreaterThanOrEqual(0);
    const channelEnd = hostSource.indexOf("safeSubscribe(channel", channelStart);
    expect(channelEnd).toBeGreaterThan(channelStart);
    const dashboardChannel = hostSource.slice(channelStart, channelEnd);

    for (const table of ["session_lineup_spots", "session_lineup_settings"]) {
      expect(subscriptionFor(dashboardChannel, table)).toContain("invalidateLineup");
    }
    expect(hostSource).toContain('invalidateSoon(["session-lineup", sessionId])');
    expect(hostSource).toContain('queryKey: ["host-dashboard", sessionId]');
    expect(hostSource).toContain('queryKey: ["session-lineup", sessionId]');
  });

  it("reconciles permitted queries after reconnect and visibility return", () => {
    expect(paymentsSource).toMatch(/safeSubscribe\(ch,\s*\(status\)\s*=>/);
    expect(hostSource).toMatch(/safeSubscribe\(channel,\s*\(status\)\s*=>/);
    expect(paymentsSource).toContain('document.addEventListener("visibilitychange", onVisible)');
    expect(paymentsSource).toContain('document.removeEventListener("visibilitychange", onVisible)');
    expect(paymentsSource).toContain('document.visibilityState === "visible"');
    expect(hostSource).toContain("startVisibleReconciliation(reconcile, 30_000)");
    expect(hostSource).toContain("stopVisibleReconciliation()");
  });

  it("starts a bounded visible recovery loop for host lineup state", () => {
    expect(hostSource).toContain("startVisibleReconciliation(reconcile, 30_000)");
    expect(hostSource).toContain("stopVisibleReconciliation()");
  });

  it("polls the joined-participant list only while its payment control is enabled", () => {
    const start = paymentsSource.indexOf("queryKey: joinedParticipantsQueryKey");
    const end = paymentsSource.indexOf("});", start);
    const query = paymentsSource.slice(start, end);
    expect(query).toContain("enabled: demoOpen");
    expect(query).toContain("refetchInterval: 30_000");
  });
});
