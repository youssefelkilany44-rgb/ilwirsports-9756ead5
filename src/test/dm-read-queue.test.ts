import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ actor: "a" as string | null, upsert: vi.fn(), listeners: new Set<() => void>() }));
vi.mock("@/lib/require-auth-client", () => ({ getClientUserId: () => state.actor }));
vi.mock("@/lib/auth-boot", () => ({ authBoot: { subscribe: (fn: () => void) => { state.listeners.add(fn); return () => state.listeners.delete(fn); } } }));
vi.mock("@/hooks/use-user-id", () => ({ useUserId: () => state.actor }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ upsert: state.upsert }) } }));
vi.mock("@/integrations/supabase/safe-channel", () => ({ createSafeChannel: vi.fn() }));
import { DM_READ_QUEUE_PREFIX, flushDmReadQueue, markMessageAsSeen } from "@/hooks/use-message-receipts";
const old = "2026-09-26T10:00:00.000001Z", newer = "2026-09-26T10:00:00.000002Z";
const key = (actor: string, at: string, thread = "thread") => DM_READ_QUEUE_PREFIX + [actor, thread, at].map(encodeURIComponent).join(":");
function queue(actor: string, at: string, thread = "thread") {
  localStorage.setItem(key(actor, at, thread), JSON.stringify({ user_id: actor, thread_id: thread, last_read_at: at }));
}
beforeEach(() => {
  localStorage.clear(); state.actor = "a"; state.listeners.clear();
  state.upsert.mockReset().mockResolvedValue({ error: null });
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
});
afterEach(async () => { await flushDmReadQueue(); vi.restoreAllMocks(); localStorage.clear(); });

describe("visible DM offline acknowledgements", () => {
  it("requires actor ownership and an explicit timestamp", async () => {
    await expect(markMessageAsSeen("thread", "b", old)).rejects.toThrow();
    await expect(markMessageAsSeen("thread", "a", "tomorrow")).rejects.toThrow();
    expect(state.upsert).not.toHaveBeenCalled();
  });
  it("queues observed timestamps offline, but does not replay unsafe legacy timestamps or other actors", async () => {
    localStorage.setItem("ilwir:dm-reads-queue:v1", JSON.stringify([{ user_id: "a", thread_id: "thread", last_read_at: "2099-01-01T00:00:00Z" }]));
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await expect(markMessageAsSeen("thread", "a", old)).rejects.toThrow("Offline");
    queue("b", newer);
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    await flushDmReadQueue();
    expect(state.upsert).toHaveBeenCalledExactlyOnceWith({ thread_id: "thread", user_id: "a", last_read_at: old }, { onConflict: "thread_id,user_id" });
    expect(localStorage.getItem(key("a", old))).toBeNull();
    expect(localStorage.getItem(key("b", newer))).not.toBeNull();
    expect(localStorage.getItem("ilwir:dm-reads-queue:v1")).not.toBeNull();
  });
  it("single-flights replay and preserves a newer cursor enqueued while an older write is in flight", async () => {
    queue("a", old);
    let finish!: (value: { error: null }) => void;
    state.upsert.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const first = flushDmReadQueue();
    const second = flushDmReadQueue();
    expect(first).toBe(second);
    queue("a", newer);
    finish({ error: null }); await first;
    expect(localStorage.getItem(key("a", newer))).not.toBeNull();
    expect(localStorage.getItem(key("a", old))).toBeNull();
    await flushDmReadQueue();
    expect(state.upsert.mock.calls.map((c) => c[0].last_read_at)).toEqual([old, newer]);
  });
  it("coalesces offline observations without deleting the newer pending key", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await expect(markMessageAsSeen("thread", "a", newer)).rejects.toThrow();
    await expect(markMessageAsSeen("thread", "a", old)).rejects.toThrow();
    expect(localStorage.getItem(key("a", old))).toBeNull();
    expect(localStorage.getItem(key("a", newer))).not.toBeNull();
  });
  it("preserves failed entries and latches an account switch during a replay", async () => {
    queue("a", old); queue("a", newer, "second");
    let finish!: (value: { error: null }) => void;
    state.upsert.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const pending = flushDmReadQueue();
    state.actor = "b"; state.listeners.forEach((fn) => fn());
    state.actor = "a"; state.listeners.forEach((fn) => fn());
    finish({ error: null }); await pending;
    expect(state.upsert).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(key("a", old))).not.toBeNull();
    state.actor = null;
  });
  it("flushes B immediately even while A's request is unresolved", async () => {
    queue("a", old); queue("b", newer);
    let finish!: (value: { error: null }) => void;
    state.upsert.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const a = flushDmReadQueue();
    state.actor = "b"; state.listeners.forEach((fn) => fn());
    const b = flushDmReadQueue();
    expect(b).not.toBe(a);
    await b;
    expect(localStorage.getItem(key("b", newer))).toBeNull();
    expect(state.upsert.mock.calls.map((c) => c[0].user_id)).toEqual(["a", "b"]);
    finish({ error: null }); await a;
    expect(localStorage.getItem(key("a", old))).not.toBeNull();
  });
  it("does not reuse a departed A flush after an A-B-A identity transition", async () => {
    queue("a", old);
    let finish!: (value: { error: null }) => void;
    state.upsert.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const first = flushDmReadQueue();
    state.actor = "b"; state.listeners.forEach((fn) => fn());
    state.actor = "a"; state.listeners.forEach((fn) => fn());
    const second = flushDmReadQueue();
    expect(second).not.toBe(first);
    await second;
    expect(localStorage.getItem(key("a", old))).toBeNull();
    finish({ error: null }); await first;
    expect(state.upsert).toHaveBeenCalledTimes(2);
  });
  it("replays the microsecond maximum once and ignores malformed storage", async () => {
    queue("a", old); queue("a", newer);
    localStorage.setItem(DM_READ_QUEUE_PREFIX + "invalid", "null");
    await flushDmReadQueue();
    expect(state.upsert).toHaveBeenCalledTimes(1);
    expect(state.upsert.mock.calls[0][0].last_read_at).toBe(newer);
    expect(localStorage.getItem(key("a", old))).toBeNull();
    expect(localStorage.getItem(key("a", newer))).toBeNull();
  });
});
