// Planner review (2026-10-20): the service-role notifier runs one RPC. Any other
// function name is refused before the service-role client is loaded, so the adapter
// cannot serve as a general service-role channel.
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  loads: 0,
  rpcCalls: [] as Array<[string, Record<string, unknown>]>,
}));

vi.mock("@/integrations/supabase/client.server", () => {
  state.loads += 1;
  return {
    supabaseAdmin: {
      rpc: async (fn: string, args: Record<string, unknown>) => {
        state.rpcCalls.push([fn, args]);
        return { data: null, error: null };
      },
    },
  };
});

beforeEach(() => {
  state.loads = 0;
  state.rpcCalls.length = 0;
  vi.resetModules();
});

describe("serviceNotifier — the one RPC it runs", () => {
  it("runs create_notification through the service-role client", async () => {
    const { serviceNotifier } = await import("@/lib/service-notifier.server");
    const args = { _user_id: "u-1", _type: "t", _title: "x" };
    const res = (await serviceNotifier.rpc("create_notification", args)) as { error: unknown };
    expect(res.error).toBeNull();
    expect(state.rpcCalls).toEqual([["create_notification", args]]);
  });

  it.each([
    "restock_order_items",
    "delete_email",
    "claim_fcm_token",
    "create_notification ",
    "CREATE_NOTIFICATION",
  ])("refuses %j without loading the service-role client", async (fn) => {
    const { serviceNotifier } = await import("@/lib/service-notifier.server");
    const res = (await serviceNotifier.rpc(fn, { _user_id: "u-1" })) as { error: { message: string } };
    expect(res.error.message).toBe(`serviceNotifier refuses ${fn}`);
    expect(state.rpcCalls).toEqual([]);
    expect(state.loads).toBe(0);
  });
});
