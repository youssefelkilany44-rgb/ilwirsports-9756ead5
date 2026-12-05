import { describe, it, expect, vi } from "vitest";
import {
  promoteWaitlistAfterCapacityIncrease,
  MAX_PROMOTIONS_PER_EDIT,
} from "@/lib/session-waitlist-promote.server";

vi.mock("@/lib/notify.server", () => ({ enqueueNotification: vi.fn(async () => undefined) }));

function client(results: Array<{ data: unknown; error: any }>) {
  const calls: any[] = [];
  return {
    calls,
    rpc: async (fn: string, args: any) => {
      calls.push([fn, args]);
      return results.shift() ?? { data: null, error: null };
    },
  };
}

describe("promoteWaitlistAfterCapacityIncrease", () => {
  it("loops until the RPC returns NULL", async () => {
    const c = client([
      { data: "u1", error: null },
      { data: "u2", error: null },
      { data: null, error: null },
    ]);
    const out = await promoteWaitlistAfterCapacityIncrease(c as any, "s1", "Game");
    expect(out).toEqual(["u1", "u2"]);
    expect(c.calls).toHaveLength(3);
    expect(c.calls[0]).toEqual(["promote_next_waitlist_player", { p_session_id: "s1" }]);
  });
  it("stops on RPC error and keeps what was promoted", async () => {
    const c = client([
      { data: "u1", error: null },
      { data: null, error: { message: "boom" } },
    ]);
    expect(await promoteWaitlistAfterCapacityIncrease(c as any, "s1", null)).toEqual(["u1"]);
  });
  it("does nothing when the waitlist is empty", async () => {
    const c = client([{ data: null, error: null }]);
    expect(await promoteWaitlistAfterCapacityIncrease(c as any, "s1", null)).toEqual([]);
    expect(c.calls).toHaveLength(1);
  });
  it("is bounded", async () => {
    const c = { n: 0, rpc: async () => ({ data: `u${++c.n}`, error: null }) };
    const out = await promoteWaitlistAfterCapacityIncrease(c as any, "s1", null);
    expect(out).toHaveLength(MAX_PROMOTIONS_PER_EDIT);
  });
});
