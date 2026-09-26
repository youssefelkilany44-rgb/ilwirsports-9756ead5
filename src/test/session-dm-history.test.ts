import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ actor: "actor", listeners: new Set<() => void>(), result: vi.fn(), calls: [] as Array<[string, ...unknown[]]> }));
vi.mock("@/lib/require-auth-client", () => ({ getClientUserId: () => state.actor }));
vi.mock("@/lib/auth-boot", () => ({ authBoot: { subscribe: (fn: () => void) => { state.listeners.add(fn); return () => state.listeners.delete(fn); } } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: (table: string) => {
  state.calls.push(["from",table]);
  const query: any = { then: (yes: any, no: any) => state.result().then(yes,no) };
  for (const name of ["select","eq","order","limit","or","abortSignal"]) query[name] = (...args: unknown[]) => { state.calls.push([name,...args]); return query; };
  return query;
} } }));
import { loadSessionDmPage, olderSessionDmFilter, mergeSessionDmMessages, reconcileSessionDmPage, type SessionDmMessage } from "@/lib/session-dm-history";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const msg = (n: number) => ({ id: id(n), sender_id: id(2), body: String(n), media_url: null, hidden_at: null, created_at: "2026-09-26T10:00:00.000001Z" });
beforeEach(() => { state.actor = "actor"; state.listeners.clear(); state.calls.length = 0; state.result.mockReset(); });
describe("session-private message history", () => {
  it("loads newest50 with a tie-safe cursor and retains reachable older history", async () => {
    state.result.mockResolvedValue({ data: Array.from({length:51},(_,n)=>msg(251-n)), error: null });
    const page = await loadSessionDmPage("actor",id(20),id(1),null);
    expect(page.messages.map((m)=>m.id)).toEqual(Array.from({length:50},(_,n)=>id(202+n)));
    expect(page.before?.id).toBe(id(202));
    expect(state.calls).toContainEqual(["eq","session_id",id(20)]);
    expect(state.calls).toContainEqual(["eq","participant_user_id",id(1)]);
    expect(state.calls).toContainEqual(["order","created_at",{ascending:false}]);
    expect(state.calls).toContainEqual(["order","id",{ascending:false}]);
    expect(state.calls).toContainEqual(["limit",51]);
  });
  it("uses timestamp plus id so tied messages do not disappear between pages", async () => {
    state.result.mockResolvedValue({data:[msg(201),msg(200)],error:null});
    const page = await loadSessionDmPage("actor",id(20),id(1),msg(202));
    expect(state.calls).toContainEqual(["or",`created_at.lt."2026-09-26T10:00:00.000001Z",and(created_at.eq."2026-09-26T10:00:00.000001Z",id.lt.${id(202)})`]);
    expect(page.messages.map((m)=>m.id)).toEqual([id(200),id(201)]);
    expect(page.before).toBeNull();
    expect(()=>olderSessionDmFilter({id:"injection",created_at:"now"})).toThrow();
  });
  it("deduplicates overlap, preserves realtime updates and orders microseconds", () => {
    const newer = {...msg(1), created_at:"2026-09-26T10:00:00.000002Z", body:"updated"};
    const merged = mergeSessionDmMessages([newer], [msg(1),msg(2)]);
    expect(merged.map((m)=>m.id)).toEqual([id(2),id(1)]);
    expect(merged[1].body).toBe("updated");
  });
  it("does not turn a failed/aborted/wrong-actor request into empty history", async () => {
    state.result.mockResolvedValue({data:null,error:{code:"42501"}});
    await expect(loadSessionDmPage("actor",id(20),id(1),null)).rejects.toThrow(/unavailable/);
    const controller = new AbortController(); controller.abort();
    await expect(loadSessionDmPage("actor",id(20),id(1),null,controller.signal)).rejects.toThrow(/cancelled/);
    state.actor = "other";
    await expect(loadSessionDmPage("actor",id(20),id(1),null)).rejects.toThrow(/Account changed/);
  });
  it("retains edits received during a page fetch without inserting unloaded history", () => {
    const edited = {...msg(2), body:null, hidden_at:"2026-09-26T11:00:00Z"};
    const rows = reconcileSessionDmPage([msg(1),msg(2)], new Map<string,SessionDmMessage>([[id(2),edited],[id(3),msg(3)]]));
    expect(rows.map((m)=>m.id)).toEqual([id(1),id(2)]);
    expect(rows[1]).toEqual(edited);
  });
});
