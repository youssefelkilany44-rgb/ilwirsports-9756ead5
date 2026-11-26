// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import rewards from "@/lib/mcp/tools/get-my-store-rewards-or-boosts";
import * as adminModule from "@/lib/mcp/tools/_admin";
import { FREE_REWARD_RECEIPT_TIMEOUT_MS } from "@/lib/store/free-reward-receipt.server";

const actor = "11111111-1111-4111-8111-111111111111";
// These direct-handler fixtures intentionally include an invalid null identity.
// Keep the SDK class assertion at the fixture boundary, including its overrides.
const contextFixture = (
  overrides: {
    isAuthenticated?: () => boolean;
    getUserId?: () => string | null | undefined;
  } = {},
) =>
  ({
    isAuthenticated: () => true,
    getToken: () => "local-test-only",
    getUserId: () => actor,
    ...overrides,
  }) as unknown as Parameters<typeof rewards.handler>[1];
const ctx = contextFixture();
const boost = {
  id: "boost-1",
  multiplier: 2,
  source: "product",
  expires_at: "2027-01-01T00:00:00Z",
  order_id: "order-1",
  created_at: "2026-11-25T00:00:00Z",
};
const none = { state: "none", claim_order_id: null, cart_eligibility: "not_evaluated" };
const unavailable = { state: "unavailable", cart_eligibility: "not_evaluated" };
const result = (data: unknown, error: unknown = null) => ({ data, error });
type QueryResult = ReturnType<typeof result>;
type BoostQuery = PromiseLike<QueryResult> & {
  select: (...args: unknown[]) => BoostQuery;
  eq: (...args: unknown[]) => BoostQuery;
  gt: (...args: unknown[]) => BoostQuery;
  limit: (...args: unknown[]) => BoostQuery;
};
const responseSchema = z
  .object({
    structuredContent: z.record(z.unknown()),
    isError: z.boolean().optional(),
  })
  .passthrough();
const errorCode = (value: unknown) =>
  z
    .object({
      structuredContent: z.object({ error: z.object({ code: z.string() }) }),
    })
    .parse(value).structuredContent.error.code;
const call = async (raw: unknown = {}, context: typeof ctx = ctx) =>
  responseSchema.parse(
    await rewards.handler(raw as Parameters<typeof rewards.handler>[0], context),
  );
const mockUserClient = (value: ReturnType<typeof client>) =>
  vi
    .spyOn(adminModule, "supabaseForUser")
    .mockReturnValue(value as unknown as ReturnType<typeof adminModule.supabaseForUser>);

function client(
  options: {
    balance?: unknown;
    boostData?: unknown;
    balanceError?: unknown;
    receipt?: unknown;
    receiptError?: unknown;
    rejectReceipt?: boolean;
    hangReceipt?: boolean;
  } = {},
) {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const receiptSignals: AbortSignal[] = [];
  const from = vi.fn((table: string) => {
    if (table !== "xp_boosts") throw new Error("unexpected table");
    const chain = (method: string, args: unknown[]): BoostQuery => {
      calls.push({ method, args });
      return query;
    };
    const query: BoostQuery = {
      select: (...args) => chain("select", args),
      eq: (...args) => chain("eq", args),
      gt: (...args) => chain("gt", args),
      limit: (...args) => chain("limit", args),
      then: (fulfilled, rejected) =>
        Promise.resolve(result(options.boostData ?? [boost])).then(fulfilled, rejected),
    };
    return query;
  });
  const rpc = vi.fn((name: string, _args?: unknown) => {
    if (name === "get_my_reward_points_balance")
      return Promise.resolve(
        result(
          options.balance === undefined ? 12345 : options.balance,
          options.balanceError ?? null,
        ),
      );
    if (name !== "commerce_my_free_reward_receipt_v1") throw new Error("unexpected RPC");
    return {
      abortSignal: (signal: AbortSignal) => {
        receiptSignals.push(signal);
        if (options.rejectReceipt) return Promise.reject(new Error("PRIVATE_TRANSPORT"));
        if (options.hangReceipt) return new Promise(() => {});
        return Promise.resolve(
          result(
            options.receipt === undefined ? none : options.receipt,
            options.receiptError ?? null,
          ),
        );
      },
    };
  });
  return { from, rpc, calls, receiptSignals };
}
beforeEach(() => vi.restoreAllMocks());
afterEach(() => vi.useRealTimers());

describe("MCP independent account reward receipt", () => {
  it("preserves exact XP fields, owner filter, whole-ledger integer balance and old bounds", async () => {
    for (const balance of [12345, -7]) {
      const sb = client({ balance });
      mockUserClient(sb);
      const value = await call();
      expect(value.structuredContent).toEqual({
        active_boosts: [boost],
        reward_points_balance: balance,
        free_product_reward: none,
      });
      expect(
        z.object(rewards.outputSchema!).strict().safeParse(value.structuredContent).success,
      ).toBe(true);
      expect(sb.calls).toContainEqual({
        method: "select",
        args: ["id, multiplier, source, expires_at, order_id, created_at"],
      });
      expect(sb.calls).toContainEqual({ method: "eq", args: ["user_id", actor] });
      expect(sb.calls).toContainEqual({ method: "limit", args: [1001] });
      expect(sb.rpc).toHaveBeenCalledWith("get_my_reward_points_balance");
      expect(sb.rpc).toHaveBeenCalledWith("commerce_my_free_reward_receipt_v1", {
        p_claim_order_id: null,
      });
      expect(sb.from).toHaveBeenCalledTimes(1);
    }
  });

  it("keeps verified points/boosts when optional SQL is missing or its result is untrusted", async () => {
    for (const options of [
      { receipt: null, receiptError: { code: "PGRST202", message: "PRIVATE_MIGRATION" } },
      { receipt: null },
      { receipt: { ...none, approved_cost: "PRIVATE_COST" } },
      { rejectReceipt: true },
    ]) {
      const sb = client(options);
      mockUserClient(sb);
      const value = await call();
      expect(value.structuredContent).toEqual({
        active_boosts: [boost],
        reward_points_balance: 12345,
        free_product_reward: unavailable,
      });
      expect(value.isError).not.toBe(true);
      expect(JSON.stringify(value)).not.toContain("PRIVATE_");
    }
  });

  it("never fabricates a zero balance or hides the original core read/contract failures", async () => {
    let sb = client({ balanceError: { message: "PRIVATE_LEDGER" } });
    mockUserClient(sb);
    let value = await call();
    expect(errorCode(value)).toBe("store_read_failed");
    expect(value.structuredContent.reward_points_balance).toBeUndefined();
    expect(JSON.stringify(value)).not.toContain("PRIVATE_LEDGER");
    for (const balance of [null, "12345", 1.5]) {
      sb = client({ balance });
      mockUserClient(sb);
      value = await call();
      expect(errorCode(value)).toBe("backend_contract_error");
    }
    sb = client({ boostData: Array(1000).fill(boost) });
    mockUserClient(sb);
    value = await call();
    expect(errorCode(value)).toBe("report_too_large");
  });

  it("refuses missing authentication and direct-handler account overrides before accessing a backend", async () => {
    const sb = client();
    const spy = mockUserClient(sb);
    expect(errorCode(await call({}, contextFixture({ getUserId: () => null })))).toBe(
      "unauthenticated",
    );
    expect(errorCode(await call({}, contextFixture({ isAuthenticated: () => false })))).toBe(
      "unauthenticated",
    );
    for (const raw of [
      { user_id: actor },
      { actor },
      { grant_id: actor },
      { claim_order_id: "wrong" },
    ]) {
      expect(errorCode(await call(raw))).toBe("invalid_request");
    }
    expect(spy).not.toHaveBeenCalled();
    expect(sb.rpc).not.toHaveBeenCalled();
  });

  it("does not block an existing balance indefinitely on an optional receipt", async () => {
    vi.useFakeTimers();
    const sb = client({ hangReceipt: true });
    mockUserClient(sb);
    const pending = call();
    await vi.advanceTimersByTimeAsync(FREE_REWARD_RECEIPT_TIMEOUT_MS);
    expect((await pending).structuredContent).toEqual({
      active_boosts: [boost],
      reward_points_balance: 12345,
      free_product_reward: unavailable,
    });
    expect(sb.receiptSignals).toHaveLength(1);
    expect(sb.receiptSignals[0].aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
