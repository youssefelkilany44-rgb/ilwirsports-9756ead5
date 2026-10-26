import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
const state = vi.hoisted(() => ({ actor: "a" as string | null, listeners: new Set<() => void>() }));
vi.mock("@/lib/require-auth-client", () => ({ getClientUserId: () => state.actor }));
vi.mock("@/lib/auth-boot", () => ({ authBoot: { subscribe: (listener: () => void) => {
  state.listeners.add(listener);
  return () => state.listeners.delete(listener);
} } }));
import { readForSessionActor } from "@/lib/session-query-actor";

beforeEach(() => { state.actor = "a"; state.listeners.clear(); });
describe("session query actor isolation", () => {
  it("returns a response only to the actor that requested it", async () => {
    await expect(readForSessionActor("a", async () => ["owned-session"])).resolves.toEqual(["owned-session"]);
  });
  it("does not start a query with mismatched identity", async () => {
    const fetch = vi.fn();
    await expect(readForSessionActor("b", fetch)).rejects.toThrow(/Account changed/);
    expect(fetch).not.toHaveBeenCalled();
    expect(state.listeners.size).toBe(0);
  });
  it("does not populate the previous actor cache with an in-flight response after logout", async () => {
    let finish!: (value: string[]) => void;
    const result = readForSessionActor("a", () => new Promise<string[]>((resolve) => { finish = resolve; }));
    state.actor = null;
    finish(["private-session"]);
    await expect(result).rejects.toThrow(/Account changed/);
  });
  it("retains public guest reads when identity stays signed out", async () => {
    state.actor = null;
    await expect(readForSessionActor(null, async () => ["public-session"])).resolves.toEqual(["public-session"]);
  });
  it("rejects A-B-A transitions and releases the temporary auth listener", async () => {
    let finish!: (value: string[]) => void;
    const result = readForSessionActor("a", () => new Promise<string[]>((resolve) => { finish = resolve; }));
    state.actor = "b";
    state.listeners.forEach((listener) => listener());
    state.actor = "a";
    state.listeners.forEach((listener) => listener());
    finish(["private-response"]);
    await expect(result).rejects.toThrow(/Account changed/);
    expect(state.listeners.size).toBe(0);
  });
  it("scopes all three route caches and does not carry another actor's placeholder", () => {
    const list = readFileSync("src/routes/_tabs.sessions.tsx", "utf8");
    const map = readFileSync("src/routes/sessions.map.tsx", "utf8");
    const detail = readFileSync("src/routes/sessions.$sessionId.tsx", "utf8");
    expect(list).toMatch(/"nearby-sessions",\s*viewerId,/);
    expect(map).toMatch(/"nearby-sessions-map",\s*user\?\.id \?\? null,/);
    // T02 (01f065045) hoisted the key into `sessionQueryKey` so the actor-change
    // branch reads the same cache entry; the key must still carry the actor.
    expect(detail).toContain('const sessionQueryKey = ["session", sessionId, authUser?.id ?? null]');
    expect(detail).toContain("queryKey: sessionQueryKey");
    for (const source of [list, map]) expect(source).toContain("previousQuery?.queryKey[1]");
    expect(detail).not.toContain("placeholderData: (prev) => prev");
    expect(detail).toContain("lastGoodScope.current !== detailScope");
    expect(map).toContain("selection?.actorId === (user?.id ?? null)");
  });
});
