import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const state = vi.hoisted(() => ({
  uid: "actor-a" as string | null,
  rpc: vi.fn(),
  stop: vi.fn(),
  channel: vi.fn(),
  callbacks: new Map<string, (payload?: { new?: { type?: string } }) => void>(),
  listeners: new Set<() => void>(),
}));
vi.mock("@/hooks/use-user-id", () => ({ useUserId: () => state.uid }));
vi.mock("@/lib/require-auth-client", () => ({ getClientUserId: () => state.uid }));
vi.mock("@/lib/auth-boot", () => ({ authBoot: { subscribe: (fn: () => void) => { state.listeners.add(fn); return () => state.listeners.delete(fn); } } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: state.rpc } }));
vi.mock("@/integrations/supabase/safe-channel", () => ({ createSafeChannel: (...args: any[]) => state.channel(...args) }));
import { useChatsUnreadSnapshot } from "@/hooks/use-chats-unread-total";

let qc: QueryClient;
const reply = (uid = state.uid, count = 4) => ({ data: { actor_id: uid, rows: [{ kind: "session_dm", key: "s:p", unread_count: count, lifecycle: null }] }, error: null });
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
const tick = (ms = 1) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-09-26T10:00:00Z"));
  state.uid = "actor-a";
  state.callbacks.clear();
  state.listeners.clear();
  state.rpc.mockReset().mockImplementation(async () => reply());
  state.stop.mockReset();
  state.channel.mockReset().mockImplementation((_name, configure) => {
    const channel = { on: (_event: string, config: {table: string}, cb: (payload?: {new?: {type?: string}}) => void) => { state.callbacks.set(config.table, cb); return channel; } };
    configure(channel);
    return state.stop;
  });
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});
afterEach(() => { cleanup(); qc.clear(); vi.useRealTimers(); });

describe("shared chats unread hook", () => {
  it("nav and inbox share one query and one ref-counted channel", async () => {
    const { result, unmount } = renderHook(() => [useChatsUnreadSnapshot(), useChatsUnreadSnapshot()], { wrapper });
    await tick();
    expect(state.rpc).toHaveBeenCalledTimes(1);
    expect(state.channel).toHaveBeenCalledTimes(1);
    expect(result.current.map((r) => r.summary?.total)).toEqual([4,4]);
    expect(state.callbacks.has("session_dm_reads")).toBe(true);
    expect(state.callbacks.has("session_dm_messages")).toBe(true);
    unmount();
    expect(state.stop).toHaveBeenCalledTimes(1);
  });
  it("coalesces message/read bursts and preserves the last count with an error state", async () => {
    const { result } = renderHook(useChatsUnreadSnapshot, { wrapper });
    await tick();
    state.rpc.mockResolvedValue({ data: null, error: { code: "network" } });
    for (let i=0;i<20;i++) state.callbacks.get("session_dm_messages")!();
    state.callbacks.get("session_dm_reads")!();
    await tick(5001);
    expect(state.rpc).toHaveBeenCalledTimes(2);
    expect(result.current.summary?.total).toBe(4);
    expect(result.current.isError).toBe(true);
  });
  it("reconciles club previews and membership through the same channel without inventing a counter", async () => {
    renderHook(useChatsUnreadSnapshot, { wrapper });
    await tick();
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    for (const table of ["club_chat_messages", "club_members"]) state.callbacks.get(table)!();
    await tick(5001);
    expect(state.channel).toHaveBeenCalledTimes(1);
    expect(state.rpc).toHaveBeenCalledTimes(2);
    expect(invalidate).toHaveBeenCalledWith({ queryKey:["chats-overview","actor-a"] }, { cancelRefetch:false });
    expect(qc.getQueryData(["chats-unread","actor-a"])).toMatchObject({ actor_id:"actor-a" });
  });
  it("only message tables are unfiltered and a burst waits the full 5s window for one RPC", async () => {
    const configs: Array<{ table: string; filter?: string }> = [];
    state.channel.mockImplementation((_name, configure) => {
      const channel = { on: (_event: string, config: { table: string; filter?: string }, cb: (payload?: {new?: {type?: string}}) => void) => { configs.push(config); state.callbacks.set(config.table, cb); return channel; } };
      configure(channel);
      return state.stop;
    });
    renderHook(useChatsUnreadSnapshot, { wrapper });
    await tick();
    const unfiltered = configs.filter((c) => !c.filter).map((c) => c.table).sort();
    expect(unfiltered).toEqual(["club_chat_messages", "dm_messages", "session_chat_messages", "session_dm_messages"]);
    for (const table of ["sessions", "clubs", "club_chat_channels", "dm_threads"]) expect(state.callbacks.has(table)).toBe(false);
    for (let i = 0; i < 10; i++) state.callbacks.get("session_chat_messages")!();
    await tick(4999);
    expect(state.rpc).toHaveBeenCalledTimes(1);
    await tick(2);
    expect(state.rpc).toHaveBeenCalledTimes(2);
  });
  it("refreshes only this actor's Requests and suggestions on a friend_request notification", async () => {
    const configs: Array<{ table: string; filter?: string; event?: string; transport?: string }> = [];
    state.channel.mockImplementation((_name, configure) => {
      const channel = { on: (event: string, config: { table: string; filter?: string }, cb: (payload?: {new?: {type?: string}}) => void) => {
        configs.push({ ...config, transport: event }); state.callbacks.set(config.table, cb); return channel;
      } };
      configure(channel);
      return state.stop;
    });
    renderHook(useChatsUnreadSnapshot, { wrapper });
    await tick();
    expect(configs).toContainEqual(expect.objectContaining({
      table:"notifications",event:"INSERT",transport:"postgres_changes",filter:"user_id=eq.actor-a",
    }));
    expect(state.callbacks.has("friendships")).toBe(false);
    const invalidate = vi.spyOn(qc,"invalidateQueries");
    state.callbacks.get("notifications")!({new:{type:"system_info"}});
    await tick(5001);
    expect(state.rpc).toHaveBeenCalledTimes(1);
    expect(invalidate).not.toHaveBeenCalledWith({queryKey:["friend-requests-incoming","actor-a"]},{cancelRefetch:false});
    state.callbacks.get("notifications")!({new:{type:"friend_request"}});
    state.callbacks.get("notifications")!({new:{type:"friend_request"}});
    await tick(5001);
    expect(state.rpc).toHaveBeenCalledTimes(2);
    expect(invalidate).toHaveBeenCalledWith({queryKey:["friend-requests-incoming","actor-a"]},{cancelRefetch:false});
    expect(invalidate).toHaveBeenCalledWith({queryKey:["people-you-might-know","actor-a"]},{cancelRefetch:false});
    expect(invalidate).not.toHaveBeenCalledWith({queryKey:["people-you-might-know","actor-b"]},{cancelRefetch:false});
  });
  it("drops the old actor immediately and rejects its late in-flight response", async () => {
    let finish!: (value: unknown) => void;
    state.rpc.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const { result, rerender } = renderHook(useChatsUnreadSnapshot, { wrapper });
    await tick();
    state.uid = "actor-b";
    state.listeners.forEach((fn) => fn());
    rerender();
    expect(result.current.summary).toBeUndefined();
    await tick();
    expect(result.current.snapshot?.actor_id).toBe("actor-b");
    await act(async () => { finish(reply("actor-a",99)); });
    await tick();
    expect(result.current.summary?.total).toBe(4);
    state.uid = null;
    state.listeners.forEach((fn) => fn());
    rerender();
    expect(result.current.summary).toBeUndefined();
  });
  it("serializes an event arriving while the previous refresh is in flight", async () => {
    renderHook(useChatsUnreadSnapshot, { wrapper });
    await tick();
    let finish!: (value: unknown) => void;
    state.rpc.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    state.callbacks.get("dm_messages")!();
    await tick(5001);
    expect(state.rpc).toHaveBeenCalledTimes(2);
    state.callbacks.get("session_dm_reads")!();
    await tick(5000);
    expect(state.rpc).toHaveBeenCalledTimes(2);
    await act(async () => { finish(reply("actor-a",2)); });
    await tick(5001);
    expect(state.rpc).toHaveBeenCalledTimes(3);
  });
  it("expires group-chat unread at the shared lifecycle boundary without polling", async () => {
    state.rpc.mockResolvedValue({ data: { actor_id: "actor-a", rows: [{
      kind: "session", key: "s", unread_count: 3,
      lifecycle: { status: "scheduled", end_at: "2026-09-26T07:00:01Z" },
    }] }, error: null });
    const { result } = renderHook(useChatsUnreadSnapshot, { wrapper });
    await tick();
    expect(result.current.summary?.total).toBe(3);
    await tick(1002);
    expect(result.current.summary?.total).toBe(0);
    expect(state.rpc).toHaveBeenCalledTimes(1);
  });
});
