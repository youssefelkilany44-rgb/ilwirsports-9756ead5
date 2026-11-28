// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { readWelcomeEligibility } from "@/lib/store/welcome-eligibility.server";
import { readFreeRewardQuote } from "@/lib/store/free-reward-quote.server";

const actor = "11111111-1111-4111-8111-111111111111";

function welcomeDb(opts: {
  viewError?: { code: string };
  isolatedOrders?: number;
  legacyOrders?: number;
  claims?: unknown;
  legacyError?: { code: string };
} = {}) {
  const reads: Array<{ table: string; filters: string[] }> = [];
  const from = vi.fn((table: string) => {
    const filters: string[] = [];
    reads.push({ table, filters });
    const q: any = {
      select: (_cols: string, _opt?: unknown) => q,
      eq: (field: string, value: string) => { filters.push(field+":"+value); return q; },
      in: (field: string, values: string[]) => { filters.push(field+":"+values.join(",")); return q; },
      limit: (n: number) => { filters.push("limit:"+n); return q; },
      maybeSingle: async () => ({ data: opts.claims ?? null, error: null }),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(table === "commerce_welcome_blocking_orders_v1"
        ? { count: opts.viewError ? null : 0, error: opts.viewError ?? null }
        : table === "store_sandbox_welcome_blocking_orders_v1" ? { count: opts.isolatedOrders ?? null, error: opts.isolatedOrders === undefined ? {code:"PGRST205"} : null } : { count: opts.legacyOrders ?? 0, error: opts.legacyError ?? null }).then(resolve),
    };
    return q;
  });
  return { db: { from }, reads };
}

function rewardDb(rpcError: { code: string } | null, grant: {
  count?: number | null; error?: { code: string } | null
}) {
  const checked = vi.fn(async () => ({ count: grant.count ?? null, error: grant.error ?? null }));
  const from = vi.fn(() => ({ select: () => ({ eq: () => ({ limit: checked }) }) }));
  const rpc = vi.fn(async () => ({ data: rpcError ? null : { status: "none", amount_cents: 0 }, error: rpcError }));
  return { db: { from, rpc }, from, rpc, checked };
}

describe("R99 Spec028/038 mixed-schema signed-in quote compatibility", () => {
  it("uses the historical conservative account-owned order rule if only the 038 welcome view is missing", async () => {
    const { db, reads } = welcomeDb({ viewError: { code: "PGRST205" }, legacyOrders: 0 });
    expect(await readWelcomeEligibility(db as any, actor)).toBe(true);
    expect(reads.map(x => x.table)).toEqual([
      "commerce_welcome_blocking_orders_v1", "store_sandbox_welcome_blocking_orders_v1", "orders", "commerce_welcome_claims",
    ]);
    expect(reads[2].filters).toEqual(expect.arrayContaining([
      "user_id:"+actor,
      "status:paid,packed,shipped,delivered,refund_requested,refunded",
    ]));
  });
  it("uses isolated sandbox history rather than counting simulated purchases as real", async () => {
    const {db,reads}=welcomeDb({viewError:{code:"PGRST205"},isolatedOrders:0,legacyOrders:1});
    expect(await readWelcomeEligibility(db as any,actor)).toBe(true);
    expect(reads.some(r=>r.table==="orders")).toBe(false);
  });
  it("never treats an old purchase or used welcome claim as first-purchase eligibility", async () => {
    expect(await readWelcomeEligibility(welcomeDb({ viewError: { code: "42P01" }, legacyOrders: 1 }).db as any, actor)).toBe(false);
    expect(await readWelcomeEligibility(welcomeDb({ viewError: { code: "42P01" }, claims: { order_id: "purchase" } }).db as any, actor)).toBe(false);
  });
  it("does not downgrade permission failures, partial reads, or unknown SQL to first-purchase eligibility", async () => {
    const permission = welcomeDb({ viewError: { code: "42501" } });
    await expect(readWelcomeEligibility(permission.db as any, actor)).rejects.toThrow("QUOTE_READ_FAILED:welcome_eligibility");
    expect(permission.reads.map(x => x.table)).toEqual(["commerce_welcome_blocking_orders_v1"]);
    await expect(readWelcomeEligibility(welcomeDb({ viewError: { code: "PGRST205" }, legacyError: { code: "42501" } }).db as any, actor))
      .rejects.toThrow("QUOTE_READ_FAILED:welcome_eligibility");
  });

  it("uses no free reward only when both feature RPC and grant table are verified absent", async () => {
    const { db, checked } = rewardDb({ code: "PGRST202" }, { error: { code: "PGRST205" } });
    expect(await readFreeRewardQuote(db as any, actor)).toEqual({ status: "none", amount_cents: 0 });
    expect(checked).toHaveBeenCalledTimes(1);
  });
  it("does not discard an issued grant or unknown reward read failure", async () => {
    await expect(readFreeRewardQuote(rewardDb({ code: "PGRST202" }, { count: 1 }).db as any, actor))
      .rejects.toThrow("QUOTE_FREE_REWARD_UNAVAILABLE");
    await expect(readFreeRewardQuote(rewardDb({ code: "PGRST202" }, { error: { code: "42501" } }).db as any, actor))
      .rejects.toThrow("QUOTE_FREE_REWARD_UNAVAILABLE");
    await expect(readFreeRewardQuote(rewardDb({ code: "PGRST500" }, { error: { code: "PGRST205" } }).db as any, actor))
      .rejects.toThrow("QUOTE_FREE_REWARD_UNAVAILABLE");
  });
  it("never calls fallback catalog queries once a real reward RPC becomes available", async () => {
    const { db, from } = rewardDb(null, { error: { code: "PGRST205" } });
    expect(await readFreeRewardQuote(db as any, actor)).toEqual({ status: "none", amount_cents: 0 });
    expect(from).not.toHaveBeenCalled();
  });
});

describe("R100 body-bearing PostgREST schema discovery", () => {
  function deployedSchema() {
    const fetch = vi.fn(async (url: URL | RequestInfo, init?: RequestInit) => {
      const path = new URL(String(url)).pathname;
      const missing = path.includes("commerce_welcome_blocking_orders_v1") || path.includes("store_sandbox_welcome_blocking_orders_v1") ||
        path.includes("commerce_free_reward_grants") || path.includes("/rpc/commerce_free_reward_quote_v1");
      if (missing) {
        const code = path.includes("/rpc/") ? "PGRST202" : "PGRST205";
        return new Response(init?.method === "HEAD" ? null : JSON.stringify({ code, message: "Schema object not found" }),
          { status: 404, headers: { "content-type": "application/json" } });
      }
      if (path.endsWith("/orders") || path.endsWith("/commerce_welcome_claims")) {
        return new Response("[]", { status: 200, headers: { "content-type": "application/json", "content-range": "*/0" } });
      }
      throw new Error("Unexpected request " + path);
    });
    return { fetch, db: createClient("https://fixture.example", "fixture-key", { global: { fetch }, auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }) };
  }
  it("recovers the original welcome calculation on a real client missing-view 404", async () => {
    const { db, fetch } = deployedSchema();
    await expect(readWelcomeEligibility(db as any, actor)).resolves.toBe(true);
    expect(fetch.mock.calls.every(([, init]) => init?.method !== "HEAD")).toBe(true);
  });
  it("proves the staged grant table is absent without losing the error body", async () => {
    const { db, fetch } = deployedSchema();
    await expect(readFreeRewardQuote(db as any, actor)).resolves.toEqual({ status: "none", amount_cents: 0 });
    expect(fetch.mock.calls.every(([, init]) => init?.method !== "HEAD")).toBe(true);
  });
});
