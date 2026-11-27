// @vitest-environment node
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
const h = vi.hoisted(() => ({ admin: vi.fn(), read: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/staff-guard.server", () => ({ assertAdmin: h.admin }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      if (table !== "commerce_free_reward_policies") throw new Error("unexpected table");
      return { select: () => ({ eq: () => ({ maybeSingle: h.read }) }) };
    },
    rpc: h.rpc,
  },
}));
import { getFreeRewardPolicy, manageFreeRewardPolicy } from "@/lib/store/free-reward-policy.server";
import { readFreeRewardQuote } from "@/lib/store/free-reward-quote.server";
import type { FreeRewardPolicy, FreeRewardPolicyResult } from "@/lib/store/free-reward-policy";
const actor = "11111111-1111-4111-8111-111111111111",
  other = "22222222-2222-4222-8222-222222222222",
  source = "33333333-3333-4333-8333-333333333333",
  variant = "44444444-4444-4444-8444-444444444444";
const rev = "55555555-5555-4555-8555-555555555555";
const policy: FreeRewardPolicy = {
  enabled: true,
  percent: 5,
  expiry_days: 30,
  currency: "MYR",
  min_margin_bps: 1000,
  targets: [{ variant_id: variant, unit_cost_cents: 500 }],
  cost_evidence: "owner fixture evidence",
};
const input = { source_product_id: source, policy };
type StoredPolicy = Partial<FreeRewardPolicy> & {
  revision: string;
  source_product_id?: string;
  updated_by?: string;
  updated_at?: string;
};
let stored: StoredPolicy | null = null;
const receipts = new Map<string, { audit_id: string; policy: StoredPolicy; replayed: boolean }>();
function confirm(p: FreeRewardPolicyResult) {
  if (p.state !== "preview") throw new Error("not preview");
  return {
    ...input,
    expected_revision: p.expected_revision,
    confirm_token: p.confirm_token,
    approval: "APPROVE REWARD COSTS" as const,
  };
}
beforeEach(() => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "local-test-only-not-production");
  h.admin.mockReset().mockResolvedValue(["admin"]);
  h.read.mockReset().mockImplementation(async () => ({ data: stored, error: null }));
  receipts.clear();
  stored = null;
  h.rpc
    .mockReset()
    .mockImplementation(
      async (
        name: string,
        args: { p_key: string; p_expected: string | null; p_policy: FreeRewardPolicy },
      ) => {
        if (name !== "configure_commerce_free_reward_v1") throw new Error("unexpected RPC");
        if (receipts.has(args.p_key))
          return { data: { ...receipts.get(args.p_key), replayed: true }, error: null };
        if ((stored?.revision ?? null) !== args.p_expected)
          return { data: null, error: { message: "FREE_REWARD_STALE_POLICY" } };
        stored = {
          ...args.p_policy,
          source_product_id: source,
          revision: rev,
          updated_by: actor,
          updated_at: "2026-11-25T00:00:00Z",
        };
        const receipt = { audit_id: rev, policy: stored, replayed: false };
        receipts.set(args.p_key, receipt);
        return { data: receipt, error: null };
      },
    );
});
afterEach(() => vi.unstubAllEnvs());
describe("account reward admin authority", () => {
  it("previews without mutation and confirms exact cost policy with idempotent receipt", async () => {
    const p = await manageFreeRewardPolicy(actor, input);
    expect(h.rpc).not.toHaveBeenCalled();
    const c = confirm(p);
    expect(await manageFreeRewardPolicy(actor, c)).toMatchObject({
      state: "confirmed",
      read_back: "verified",
      replayed: false,
    });
    expect(await manageFreeRewardPolicy(actor, c)).toMatchObject({
      state: "confirmed",
      replayed: true,
    });
    expect(receipts.size).toBe(1);
    expect(h.rpc.mock.calls[0][1]).toMatchObject({
      p_actor: actor,
      p_source: source,
      p_expected: null,
      p_policy: policy,
    });
  });
  it("refuses cross-actor, changed cost, missing explicit approval and invalid margin", async () => {
    const c = confirm(await manageFreeRewardPolicy(actor, input));
    await expect(manageFreeRewardPolicy(other, c)).rejects.toThrow("confirm_token_invalid");
    await expect(
      manageFreeRewardPolicy(actor, { ...c, policy: { ...policy, percent: 10 } }),
    ).rejects.toThrow("confirm_token_stale");
    await expect(manageFreeRewardPolicy(actor, { ...c, approval: undefined })).rejects.toThrow(
      "Explicit cost approval",
    );
    await expect(
      manageFreeRewardPolicy(actor, { ...input, policy: { ...policy, min_margin_bps: 0 } }),
    ).rejects.toThrow("approved costs");
    expect(h.rpc).not.toHaveBeenCalled();
  });
  it("refuses role before reading private costs", async () => {
    h.admin.mockRejectedValueOnce(new Error("Staff access required"));
    await expect(getFreeRewardPolicy(other, { source_product_id: source })).rejects.toThrow(
      "Staff",
    );
    expect(h.read).not.toHaveBeenCalled();
  });
  it("refuses revision changed after preview", async () => {
    const c = confirm(await manageFreeRewardPolicy(actor, input));
    stored = { revision: rev };
    await expect(manageFreeRewardPolicy(actor, c)).rejects.toThrow("FREE_REWARD_STALE_POLICY");
  });
  it("fails closed if service quote is invalid or unavailable", async () => {
    const client = {
      rpc: vi
        .fn()
        .mockResolvedValue({ data: { status: "expired", amount_cents: 100 }, error: null }),
    };
    await expect(readFreeRewardQuote(client, actor)).rejects.toThrow(
      "QUOTE_FREE_REWARD_UNAVAILABLE",
    );
    client.rpc.mockResolvedValue({ data: { status: "none", amount_cents: 0 }, error: null });
    expect(await readFreeRewardQuote(client, actor)).toEqual({ status: "none", amount_cents: 0 });
    expect(client.rpc).toHaveBeenLastCalledWith("commerce_free_reward_quote_v1", {
      p_user: actor,
      p_lines: null,
      p_currency: null,
    });
  });
});
