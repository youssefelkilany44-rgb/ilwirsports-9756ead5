import { describe, expect, it, vi } from "vitest";
import getMyOrdersAndBoostsTool from "@/lib/mcp/tools/get-my-orders-and-boosts";
import getMyStoreRewardsTool from "@/lib/mcp/tools/get-my-store-rewards-or-boosts";
import * as adminModule from "@/lib/mcp/tools/_admin";

const ctx = {
  isAuthenticated: () => true,
  getToken: () => "valid-token",
  getUserId: () => "user-123",
} as any;

function result(data: unknown[] = [], error: unknown = null) {
  return { data, error };
}

function mockStoreClient(overrides: Record<string, unknown> = {}) {
  const mockFrom = vi.fn((table: string) => {
    const response = overrides[table] ?? result();
    if (table === "orders") {
      return {
        select: vi.fn(() => ({
          order: vi.fn(() => ({ limit: vi.fn().mockResolvedValue(response) })),
        })),
      };
    }
    if (table === "xp_boosts") {
      return { select: vi.fn(() => ({ gt: vi.fn().mockResolvedValue(response) })) };
    }
    return { select: vi.fn(() => ({ limit: vi.fn().mockResolvedValue(response) })) };
  });
  return { from: mockFrom } as any;
}

describe("MCP customer store read contracts", () => {
  it("does not turn an orders read failure into an empty success", async () => {
    vi.spyOn(adminModule, "supabaseForUser").mockReturnValue(
      mockStoreClient({ orders: result([], { message: "orders unavailable" }) }),
    );

    const response: any = await getMyOrdersAndBoostsTool.handler({}, ctx);

    expect(response.isError).toBe(true);
    expect(response.structuredContent?.error?.code).toBe("store_read_failed");
    expect(response.structuredContent?.orders).toBeUndefined();
  });

  it("does not turn a reward-ledger failure into a zero balance", async () => {
    vi.spyOn(adminModule, "supabaseForUser").mockReturnValue(
      mockStoreClient({ reward_points_ledger: result([], { message: "ledger unavailable" }) }),
    );

    const response: any = await getMyStoreRewardsTool.handler({ claim_order_id: undefined }, ctx);

    expect(response.isError).toBe(true);
    expect(response.structuredContent?.error?.code).toBe("store_read_failed");
    expect(response.structuredContent?.reward_points_balance).toBeUndefined();
  });
});
