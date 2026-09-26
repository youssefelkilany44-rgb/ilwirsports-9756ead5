import { beforeEach, describe, expect, it, vi } from "vitest";
const auth = vi.hoisted(() => ({ actor: "actor-a", listeners: new Set<() => void>() }));
vi.mock("@/lib/require-auth-client", () => ({ getClientUserId: () => auth.actor }));
vi.mock("@/lib/auth-boot", () => ({ authBoot: { subscribe: (fn: () => void) => {
  auth.listeners.add(fn);
  return () => auth.listeners.delete(fn);
} } }));
import { readSessionOccupancy } from "@/lib/session-occupancy";
beforeEach(() => { auth.actor = "actor-a"; auth.listeners.clear(); });

describe("session occupancy transport", () => {
  it("coalesces simultaneous cards without caching counts or sharing authenticated clients", async () => {
    const rpc = vi.fn().mockImplementation((_name, { _session_ids }) => Promise.resolve({
      data: _session_ids.map((session_id: string) => ({ session_id, joined_count: 1 })), error: null,
    }));
    const client = { rpc } as any;
    const [a, b] = await Promise.all([readSessionOccupancy(client, ["a"], "actor-a"), readSessionOccupancy(client, ["b"], "actor-a")]);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect([...a.keys()]).toEqual(["a"]);
    expect([...b.keys()]).toEqual(["b"]);
    await readSessionOccupancy(client, ["a"], "actor-a");
    expect(rpc).toHaveBeenCalledTimes(2);
    await Promise.all([readSessionOccupancy({ rpc } as any, ["a"], "actor-a"), readSessionOccupancy({ rpc } as any, ["a"], "actor-a")]);
    expect(rpc).toHaveBeenCalledTimes(4);
    const old = readSessionOccupancy(client, ["private-a"], "actor-a");
    auth.actor = "actor-b";
    auth.listeners.forEach((fn) => fn());
    const current = readSessionOccupancy(client, ["private-b"], "actor-b");
    await expect(old).rejects.toThrow(/Account changed/);
    await expect(current).resolves.toEqual(new Map([["private-b", 1]]));
    expect(rpc).toHaveBeenCalledTimes(6);
    expect(rpc.mock.calls[4][1]._session_ids).toEqual(["private-a"]);
    expect(rpc.mock.calls[5][1]._session_ids).toEqual(["private-b"]);
  });
  it("rejects an in-flight occupancy response after an A-B-A identity transition", async () => {
    let finish!: (value: unknown) => void;
    const rpc = vi.fn(() => new Promise((resolve) => { finish = resolve; }));
    const pending = readSessionOccupancy({ rpc } as any, ["private"], "actor-a");
    await Promise.resolve();
    auth.actor = "actor-b";
    auth.listeners.forEach((fn) => fn());
    auth.actor = "actor-a";
    auth.listeners.forEach((fn) => fn());
    finish({ data: [{ session_id: "private", joined_count: 7 }], error: null });
    await expect(pending).rejects.toThrow(/Account changed/);
    expect(auth.listeners.size).toBe(0);
  });
  it("keeps proven zero distinct from a missing/hidden session", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ session_id: "public", joined_count: 0 }], error: null });
    const result = await readSessionOccupancy({ rpc } as any, ["public", "private"]);
    expect(result.get("public")).toBe(0);
    expect(result.has("private")).toBe(false);
    expect(rpc).toHaveBeenCalledWith("get_session_occupancy", { _session_ids: ["public", "private"] });
  });
  it.each([
    { data: null, error: { code: "42501" } },
    { data: null, error: null },
    { data: [{ session_id: "public", joined_count: -1 }], error: null },
    { data: [{ session_id: "public", joined_count: "1" }], error: null },
    { data: [{ session_id: "not-requested", joined_count: 1 }], error: null },
  ])("rejects unavailable or malformed counts, never normalizes to zero", async (reply) => {
    const rpc = vi.fn().mockResolvedValue(reply);
    await expect(readSessionOccupancy({ rpc } as any, ["public"])).rejects.toThrow();
  });
  it("deduplicates and bounds batches without truncating the requested set", async () => {
    const rpc = vi.fn().mockImplementation((_name, { _session_ids }) => Promise.resolve({
      data: _session_ids.map((session_id: string) => ({ session_id, joined_count: 1 })), error: null,
    }));
    const ids = Array.from({ length: 101 }, (_, i) => String(i));
    const result = await readSessionOccupancy({ rpc } as any, [...ids, "0"]);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls.map((call) => call[1]._session_ids.length)).toEqual([100, 1]);
    expect(result.size).toBe(101);
  });
});
