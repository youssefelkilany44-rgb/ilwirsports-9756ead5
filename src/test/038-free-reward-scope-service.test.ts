import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ admin: vi.fn(), read: vi.fn(), rpc: vi.fn(), auditRead: vi.fn() }));
vi.mock("@/lib/staff-guard.server", () => ({ assertAdmin: h.admin }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      if (table === "commerce_free_reward_policies")
        return { select: () => ({ eq: () => ({ maybeSingle: h.read }) }) };
      if (table !== "store_audit_log") throw new Error("unexpected table");
      const filters: Record<string, string> = {};
      const query = {
        eq: (column: string, value: string) => {
          filters[column] = value;
          return query;
        },
        maybeSingle: () => h.auditRead(filters),
      };
      return { select: () => query };
    },
    rpc: h.rpc,
  },
}));
import {
  getFreeRewardPolicy,
  resolveFreeRewardScope,
  manageFreeRewardPolicy,
} from "@/lib/store/free-reward-policy.server";
import {
  freeRewardPolicyFromRecord,
  type FreeRewardPolicy,
  type FreeRewardPolicyRecord,
  type FreeRewardPolicyResult,
} from "@/lib/store/free-reward-policy";
import {
  CONFIRM_TOKEN_TTL_MS,
  issueConfirmToken,
  verifyConfirmTokenEnvelope,
} from "@/lib/mcp/tools/_confirm-token";
import {
  approvedPolicy,
  policyRecord,
  resolution,
  SOURCE,
  OTHER_SOURCE,
  ACTOR,
  OTHER_ACTOR,
  PRODUCT,
  COLLECTION,
  AUDIT,
  NEXT_REVISION,
} from "./fixtures/free-reward-scope";

type RawRecord = Omit<FreeRewardPolicyRecord, "scope"> & {
  scope?: FreeRewardPolicyRecord["scope"];
};
let stored: RawRecord | null;
const receipts = new Map<string, { audit_id: string; policy: RawRecord; replayed: boolean }>();
type ConfigureArgs = {
  p_actor: string;
  p_source: string;
  p_expected: string | null;
  p_policy: FreeRewardPolicy;
  p_key: string;
};
type Audit = {
  id: string;
  actor: string;
  entity_id: string;
  action: string;
  entity: string;
  idempotency_key: string;
  omni_product_request: {
    source_product_id: string;
    expected_revision: string | null;
    policy: FreeRewardPolicy;
  };
  after: RawRecord;
};
const audits = new Map<string, Audit>();
function command(policy = approvedPolicy()) {
  return { source_product_id: SOURCE, policy };
}
function confirmation(result: FreeRewardPolicyResult) {
  if (result.state !== "preview") throw new Error("preview required");
  return {
    source_product_id: SOURCE,
    policy: result.proposed,
    expected_revision: result.expected_revision,
    confirm_token: result.confirm_token,
    ...(result.proposed.enabled ? { approval: "APPROVE REWARD COSTS" as const } : {}),
  };
}
function configureCalls() {
  return h.rpc.mock.calls.filter(([name]) => name === "configure_commerce_free_reward_v1");
}
async function database(name: string, raw: unknown) {
  if (name === "resolve_commerce_free_reward_scope_v1") return { data: resolution(), error: null };
  if (name !== "configure_commerce_free_reward_v1") throw new Error("unexpected RPC");
  const args = raw as ConfigureArgs;
  const prior = receipts.get(args.p_key);
  if (prior) return { data: { ...prior, replayed: true }, error: null };
  if ((stored?.revision ?? null) !== args.p_expected)
    return { data: null, error: { message: "FREE_REWARD_STALE_POLICY" } };
  stored = {
    ...args.p_policy,
    scope: args.p_policy.scope ?? null,
    source_product_id: SOURCE,
    revision: NEXT_REVISION,
    updated_by: ACTOR,
    updated_at: "2026-11-25T09:00:00.000Z",
  };
  const receipt = { audit_id: AUDIT, policy: stored as RawRecord, replayed: false };
  receipts.set(args.p_key, receipt);
  const key = `free-reward-policy:v1:${args.p_key}`;
  audits.set(key, {
    id: AUDIT,
    actor: args.p_actor,
    entity_id: args.p_source,
    action: "mcp.admin_set_free_product_reward",
    entity: "commerce_free_reward_policies",
    idempotency_key: key,
    omni_product_request: {
      source_product_id: args.p_source,
      expected_revision: args.p_expected,
      policy: args.p_policy,
    },
    after: receipt.policy,
  });
  return { data: receipt, error: null };
}

beforeEach(() => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "local-reward-scope-test-only");
  stored = null;
  receipts.clear();
  audits.clear();
  h.admin.mockReset().mockResolvedValue(["admin"]);
  h.read.mockReset().mockImplementation(async () => ({ data: stored, error: null }));
  h.rpc.mockReset().mockImplementation(database);
  h.auditRead.mockReset().mockImplementation(async (filters: Record<string, string>) => ({
    data: audits.get(filters.idempotency_key) ?? null,
    error: null,
  }));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("shared admin reward scope authority", () => {
  it("checks admin authority before resolving or disclosing private saved costs", async () => {
    h.admin.mockRejectedValue(new Error("Staff access required"));
    await expect(
      resolveFreeRewardScope(OTHER_ACTOR, {
        source_product_id: SOURCE,
        currency: "MYR",
        scope: resolution().scope,
      }),
    ).rejects.toThrow("Staff access required");
    await expect(getFreeRewardPolicy(OTHER_ACTOR, { source_product_id: SOURCE })).rejects.toThrow(
      "Staff access required",
    );
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.read).not.toHaveBeenCalled();
  });

  it("sends selector-only input with the verified actor and accepts only the complete matching envelope", async () => {
    const scope = { version: 1, product_ids: [PRODUCT], collection_ids: [COLLECTION] };
    expect(
      await resolveFreeRewardScope(ACTOR, { source_product_id: SOURCE, currency: "MYR", scope }),
    ).toEqual(resolution());
    expect(h.rpc).toHaveBeenCalledWith("resolve_commerce_free_reward_scope_v1", {
      p_actor: ACTOR,
      p_source: SOURCE,
      p_scope: scope,
      p_currency: "MYR",
    });
    h.rpc.mockResolvedValueOnce({ data: { ...resolution(), target_count: 2 }, error: null });
    await expect(
      resolveFreeRewardScope(ACTOR, { source_product_id: SOURCE, currency: "MYR", scope }),
    ).rejects.toThrow("FREE_REWARD_SCOPE_UNAVAILABLE");
    h.rpc.mockResolvedValueOnce({
      data: resolution([], { version: 1, product_ids: [], collection_ids: [COLLECTION] }),
      error: null,
    });
    await expect(
      resolveFreeRewardScope(ACTOR, { source_product_id: SOURCE, currency: "MYR", scope }),
    ).rejects.toThrow("FREE_REWARD_SCOPE_UNAVAILABLE");
    expect(configureCalls()).toHaveLength(0);
  });

  it("previews the exact full scope and cost payload without any configuration write", async () => {
    const policy = approvedPolicy({
      targets: [{ ...approvedPolicy().targets[0], unit_cost_cents: 0 }],
    });
    const result = await manageFreeRewardPolicy(ACTOR, command(policy));
    expect(result).toMatchObject({ state: "preview", proposed: policy, expected_revision: null });
    expect(h.rpc).toHaveBeenCalledTimes(1);
    expect(h.rpc.mock.calls[0][0]).toBe("resolve_commerce_free_reward_scope_v1");
    expect(configureCalls()).toHaveLength(0);
  });

  it("refuses stale catalog snapshots before issuing an approval", async () => {
    h.rpc.mockResolvedValueOnce({
      data: resolution(undefined, undefined, "b".repeat(64)),
      error: null,
    });
    await expect(manageFreeRewardPolicy(ACTOR, command())).rejects.toThrow(
      "FREE_REWARD_SCOPE_STALE",
    );
    expect(configureCalls()).toHaveLength(0);
  });

  it("requires the exact actor, costs, scope revision, expected policy revision and explicit owner approval", async () => {
    const exact = confirmation(await manageFreeRewardPolicy(ACTOR, command()));
    h.rpc.mockClear();
    h.read.mockClear();
    await expect(manageFreeRewardPolicy(OTHER_ACTOR, exact)).rejects.toThrow(
      "confirm_token_invalid",
    );
    await expect(
      manageFreeRewardPolicy(ACTOR, {
        ...exact,
        policy: {
          ...exact.policy,
          scope: { ...exact.policy.scope!, catalog_revision: "b".repeat(64) },
        },
      }),
    ).rejects.toThrow("confirm_token_stale");
    await expect(
      manageFreeRewardPolicy(ACTOR, {
        ...exact,
        policy: {
          ...exact.policy,
          targets: exact.policy.targets.map((target) => ({ ...target, unit_cost_cents: 0 })),
        },
      }),
    ).rejects.toThrow("confirm_token_stale");
    await expect(
      manageFreeRewardPolicy(ACTOR, { ...exact, expected_revision: NEXT_REVISION }),
    ).rejects.toThrow("confirm_token_stale");
    await expect(manageFreeRewardPolicy(ACTOR, { ...exact, approval: undefined })).rejects.toThrow(
      "Explicit cost approval required",
    );
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.read).not.toHaveBeenCalled();
  });

  it("submits the exact signed payload without resolving current membership before confirmation or replay", async () => {
    const exact = confirmation(await manageFreeRewardPolicy(ACTOR, command()));
    h.rpc.mockClear();
    h.rpc.mockImplementation(async (name, args) => {
      if (name === "resolve_commerce_free_reward_scope_v1")
        throw new Error("catalog membership changed after approval");
      return database(name, args);
    });
    expect(await manageFreeRewardPolicy(ACTOR, exact)).toMatchObject({
      state: "confirmed",
      read_back: "verified",
      replayed: false,
    });
    expect(await manageFreeRewardPolicy(ACTOR, exact)).toMatchObject({
      state: "confirmed",
      read_back: "verified",
      replayed: true,
    });
    expect(h.rpc.mock.calls.every(([name]) => name === "configure_commerce_free_reward_v1")).toBe(
      true,
    );
    expect(configureCalls()[0][1]).toMatchObject({
      p_actor: ACTOR,
      p_source: SOURCE,
      p_expected: null,
      p_policy: exact.policy,
    });
    expect(configureCalls()[0][1].p_key).toBe(configureCalls()[1][1].p_key);
    expect(receipts.size).toBe(1);
  });

  it("preserves the frozen padded-evidence policy for exact disable without any fresh expansion", async () => {
    stored = policyRecord(approvedPolicy({ cost_evidence: "  owner invoice approved  " }));
    const saved = await getFreeRewardPolicy(ACTOR, { source_product_id: SOURCE });
    if (!saved) throw new Error("fixture missing");
    h.rpc.mockImplementation(async (name, args) => {
      if (name === "resolve_commerce_free_reward_scope_v1")
        return { data: null, error: { message: "FREE_REWARD_SCOPE_COLLECTION_UNAVAILABLE" } };
      return database(name, args);
    });
    const disabled = { ...freeRewardPolicyFromRecord(saved), enabled: false };
    const preview = await manageFreeRewardPolicy(ACTOR, command(disabled));
    expect(h.rpc).not.toHaveBeenCalled();
    const result = await manageFreeRewardPolicy(ACTOR, confirmation(preview));
    expect(result).toMatchObject({
      state: "confirmed",
      read_back: "verified",
      policy: {
        enabled: false,
        cost_evidence: "  owner invoice approved  ",
        scope: saved.scope,
        targets: saved.targets,
      },
    });
    expect(h.rpc).toHaveBeenCalledTimes(1);
    expect(configureCalls()[0][1].p_policy).toEqual(disabled);
  });

  it("does not extend the disable exception to other changed terms or re-enabling", async () => {
    stored = policyRecord();
    h.rpc.mockResolvedValue({
      data: null,
      error: { message: "FREE_REWARD_SCOPE_COLLECTION_UNAVAILABLE" },
    });
    await expect(
      manageFreeRewardPolicy(ACTOR, command(approvedPolicy({ enabled: false, percent: 10 }))),
    ).rejects.toThrow("FREE_REWARD_SCOPE_COLLECTION_UNAVAILABLE");
    stored = policyRecord(approvedPolicy({ enabled: false }));
    await expect(manageFreeRewardPolicy(ACTOR, command())).rejects.toThrow(
      "FREE_REWARD_SCOPE_COLLECTION_UNAVAILABLE",
    );
    expect(configureCalls()).toHaveLength(0);
  });

  it("refuses to discard an existing scope but keeps historical legacy record/replay normalization", async () => {
    stored = policyRecord();
    const legacy = approvedPolicy();
    delete legacy.scope;
    await expect(manageFreeRewardPolicy(ACTOR, command(legacy))).rejects.toThrow(
      "FREE_REWARD_SCOPE_REQUIRED",
    );
    await expect(
      manageFreeRewardPolicy(ACTOR, command({ ...legacy, scope: null })),
    ).rejects.toThrow("FREE_REWARD_SCOPE_REQUIRED");
    stored = null;
    const exact = confirmation(await manageFreeRewardPolicy(ACTOR, command(legacy)));
    const result = await manageFreeRewardPolicy(ACTOR, exact);
    expect(result).toMatchObject({
      state: "confirmed",
      read_back: "verified",
      policy: { scope: null },
    });
    const historic = receipts.values().next().value!;
    delete historic.policy.scope;
    stored = { ...historic.policy, scope: null };
    expect(await manageFreeRewardPolicy(ACTOR, exact)).toMatchObject({
      state: "confirmed",
      replayed: true,
      read_back: "verified",
    });
    expect(configureCalls().at(-1)![1].p_policy).not.toHaveProperty("scope");
  });

  it("keeps a lost-response retry on the same operation and distinguishes unavailable from superseded read-back", async () => {
    const exact = confirmation(await manageFreeRewardPolicy(ACTOR, command()));
    let lost = true;
    h.rpc.mockImplementation(async (name, args) => {
      const result = await database(name, args);
      if (lost && name === "configure_commerce_free_reward_v1") {
        lost = false;
        throw new Error("response lost after commit");
      }
      return result;
    });
    await expect(manageFreeRewardPolicy(ACTOR, exact)).rejects.toThrow(
      "FREE_REWARD_CONFIRMATION_UNCERTAIN",
    );
    h.read.mockResolvedValueOnce({ data: null, error: { message: "unavailable" } });
    expect(await manageFreeRewardPolicy(ACTOR, exact)).toMatchObject({
      state: "confirmed",
      replayed: true,
      read_back: "unavailable",
    });
    stored = { ...stored!, revision: ACTOR };
    expect(await manageFreeRewardPolicy(ACTOR, exact)).toMatchObject({
      state: "confirmed",
      replayed: true,
      read_back: "superseded",
    });
    const keys = configureCalls().map(([, args]) => args.p_key);
    expect(new Set(keys).size).toBe(1);
    expect(receipts.size).toBe(1);
  });

  it("recovers a committed lost response after expiry using only the exact signed request's durable receipt", async () => {
    const start = 1800000000000;
    const clock = vi.spyOn(Date, "now").mockReturnValue(start);
    const exact = confirmation(await manageFreeRewardPolicy(ACTOR, command()));
    h.rpc.mockImplementationOnce(async (name, args) => {
      await database(name, args);
      throw new Error("response lost after durable commit");
    });
    await expect(manageFreeRewardPolicy(ACTOR, exact)).rejects.toThrow(
      "FREE_REWARD_CONFIRMATION_UNCERTAIN",
    );
    const key = `free-reward-policy:v1:${configureCalls()[0][1].p_key}`;
    h.rpc.mockClear();
    h.read.mockClear();
    clock.mockReturnValue(start + CONFIRM_TOKEN_TTL_MS + 1);
    expect(await manageFreeRewardPolicy(ACTOR, exact)).toMatchObject({
      state: "confirmed",
      audit_id: AUDIT,
      replayed: true,
      read_back: "verified",
      policy: exact.policy,
    });
    expect(h.auditRead).toHaveBeenCalledWith({ idempotency_key: key });
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.read).toHaveBeenCalledTimes(1);
    expect(receipts.size).toBe(1);
    expect(audits.size).toBe(1);
  });

  it("never mutates or re-resolves an expired approval with no durable receipt", async () => {
    const start = 1800000000000;
    const clock = vi.spyOn(Date, "now").mockReturnValue(start);
    const exact = confirmation(await manageFreeRewardPolicy(ACTOR, command()));
    h.rpc.mockClear();
    h.read.mockClear();
    clock.mockReturnValue(start + CONFIRM_TOKEN_TTL_MS + 1);
    await expect(manageFreeRewardPolicy(ACTOR, exact)).rejects.toThrow("confirm_token_expired");
    expect(h.auditRead).toHaveBeenCalledTimes(1);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.read).not.toHaveBeenCalled();
    expect(receipts.size).toBe(0);
    expect(audits.size).toBe(0);
    expect(stored).toBeNull();
  });

  it("does not disclose an expired receipt for altered input, a forged token, another actor/source or another tool", async () => {
    const start = 1800000000000;
    const clock = vi.spyOn(Date, "now").mockReturnValue(start);
    const exact = confirmation(await manageFreeRewardPolicy(ACTOR, command()));
    await manageFreeRewardPolicy(ACTOR, exact);
    const envelope = verifyConfirmTokenEnvelope({
      token: exact.confirm_token,
      actorId: ACTOR,
      tool: "admin_set_free_product_reward",
      target: SOURCE,
    });
    if (!envelope.ok) throw new Error("fixture token invalid");
    const otherTool = issueConfirmToken({
      actorId: ACTOR,
      tool: "admin_update_product",
      target: SOURCE,
      fingerprint: envelope.fingerprint,
      nowMs: start,
    });
    const forged =
      exact.confirm_token.slice(0, -1) + (exact.confirm_token.endsWith("a") ? "b" : "a");
    clock.mockReturnValue(start + CONFIRM_TOKEN_TTL_MS + 1);
    h.rpc.mockClear();
    h.read.mockClear();
    h.auditRead.mockClear();
    await expect(manageFreeRewardPolicy(OTHER_ACTOR, exact)).rejects.toThrow(
      "confirm_token_invalid",
    );
    await expect(
      manageFreeRewardPolicy(ACTOR, { ...exact, source_product_id: OTHER_SOURCE }),
    ).rejects.toThrow("confirm_token_invalid");
    await expect(
      manageFreeRewardPolicy(ACTOR, { ...exact, confirm_token: otherTool }),
    ).rejects.toThrow("confirm_token_invalid");
    await expect(
      manageFreeRewardPolicy(ACTOR, { ...exact, confirm_token: forged }),
    ).rejects.toThrow("confirm_token_invalid");
    await expect(
      manageFreeRewardPolicy(ACTOR, {
        ...exact,
        policy: { ...exact.policy, cost_evidence: ` ${exact.policy.cost_evidence}` },
      }),
    ).rejects.toThrow("confirm_token_stale");
    await expect(
      manageFreeRewardPolicy(ACTOR, { ...exact, expected_revision: NEXT_REVISION }),
    ).rejects.toThrow("confirm_token_stale");
    expect(h.auditRead).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.read).not.toHaveBeenCalled();
  });

  it.each(["actor", "source", "action", "entity", "key", "request"] as const)(
    "requires an exact %s binding on an expired approval's audit row",
    async (field) => {
      const start = 1800000000000;
      const clock = vi.spyOn(Date, "now").mockReturnValue(start);
      const exact = confirmation(await manageFreeRewardPolicy(ACTOR, command()));
      await manageFreeRewardPolicy(ACTOR, exact);
      const audit = audits.values().next().value!;
      if (field === "actor") audit.actor = OTHER_ACTOR;
      if (field === "source") audit.entity_id = OTHER_SOURCE;
      if (field === "action") audit.action = "mcp.other_action";
      if (field === "entity") audit.entity = "products";
      if (field === "key") audit.idempotency_key += "changed";
      if (field === "request")
        audit.omni_product_request = {
          ...audit.omni_product_request,
          policy: { ...exact.policy, percent: 10 },
        };
      clock.mockReturnValue(start + CONFIRM_TOKEN_TTL_MS + 1);
      h.rpc.mockClear();
      h.read.mockClear();
      await expect(manageFreeRewardPolicy(ACTOR, exact)).rejects.toThrow(
        "FREE_REWARD_IDEMPOTENCY_CONFLICT",
      );
      expect(h.rpc).not.toHaveBeenCalled();
      expect(h.read).not.toHaveBeenCalled();
    },
  );

  it("preserves legacy omitted scope in expired audit proof while normalizing only the historical receipt/read-back", async () => {
    const start = 1800000000000;
    const clock = vi.spyOn(Date, "now").mockReturnValue(start);
    const legacy = approvedPolicy({ cost_evidence: "  approved historical invoice  " });
    delete legacy.scope;
    const exact = confirmation(await manageFreeRewardPolicy(ACTOR, command(legacy)));
    await manageFreeRewardPolicy(ACTOR, exact);
    const audit = audits.values().next().value!;
    delete audit.after.scope;
    stored = { ...audit.after, scope: null };
    clock.mockReturnValue(start + CONFIRM_TOKEN_TTL_MS + 1);
    h.rpc.mockClear();
    expect(await manageFreeRewardPolicy(ACTOR, exact)).toMatchObject({
      state: "confirmed",
      replayed: true,
      read_back: "verified",
      policy: { scope: null, cost_evidence: "  approved historical invoice  " },
    });
    expect(audit.omni_product_request.policy).not.toHaveProperty("scope");
    audit.omni_product_request = {
      ...audit.omni_product_request,
      policy: { ...legacy, scope: null },
    };
    await expect(manageFreeRewardPolicy(ACTOR, exact)).rejects.toThrow(
      "FREE_REWARD_IDEMPOTENCY_CONFLICT",
    );
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it.each(["unavailable audit", "invalid original policy"])(
    "keeps an expired result uncertain after %s instead of inventing success",
    async (failure) => {
      const start = 1800000000000;
      const clock = vi.spyOn(Date, "now").mockReturnValue(start);
      const exact = confirmation(await manageFreeRewardPolicy(ACTOR, command()));
      await manageFreeRewardPolicy(ACTOR, exact);
      if (failure === "unavailable audit")
        h.auditRead.mockRejectedValueOnce(new Error("audit read unavailable"));
      else
        audits.values().next().value!.after = { ...stored!, cost_evidence: "different approval" };
      clock.mockReturnValue(start + CONFIRM_TOKEN_TTL_MS + 1);
      h.rpc.mockClear();
      h.read.mockClear();
      await expect(manageFreeRewardPolicy(ACTOR, exact)).rejects.toThrow(
        "FREE_REWARD_CONFIRMATION_UNCERTAIN",
      );
      expect(h.rpc).not.toHaveBeenCalled();
      expect(h.read).not.toHaveBeenCalled();
    },
  );

  it.each([
    "FREE_REWARD_SCOPE_STALE",
    "FREE_REWARD_SCOPE_CATALOG_BUSY",
    "FREE_REWARD_SCOPE_TARGET_LIMIT",
    "FREE_REWARD_STALE_POLICY",
  ])("reports %s without exposing database text or claiming a saved policy", async (code) => {
    const exact = confirmation(await manageFreeRewardPolicy(ACTOR, command()));
    h.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: `${code}: internal database details` },
    });
    try {
      await manageFreeRewardPolicy(ACTOR, exact);
      throw new Error("expected refusal");
    } catch (error) {
      expect(error).toMatchObject({ code });
      expect((error as Error).message).not.toContain("internal database details");
    }
    expect(stored).toBeNull();
  });
});
