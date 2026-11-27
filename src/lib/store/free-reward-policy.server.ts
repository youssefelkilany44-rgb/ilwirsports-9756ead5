import { createHash } from "node:crypto";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertAdmin } from "@/lib/staff-guard.server";
import {
  issueConfirmToken,
  verifyConfirmToken,
  verifyConfirmTokenEnvelope,
} from "@/lib/mcp/tools/_confirm-token";
import { canonicalJson } from "@/lib/store/mutation-protocol.server";
import {
  freeRewardCommandSchema,
  freeRewardRecordSchema,
  freeRewardPolicyResultSchema,
  freeRewardPolicyBlockers,
  freeRewardReadSchema,
  freeRewardScopeResolveSchema,
  freeRewardScopeResolutionSchema,
  freeRewardPolicyFromRecord,
  type FreeRewardPolicy,
  type FreeRewardPolicyRecord,
} from "./free-reward-policy";
import { FreeRewardError, freeRewardErrorDetails } from "./free-reward-errors";

const TOOL = "admin_set_free_product_reward";
const hash = (value: unknown) => createHash("sha256").update(canonicalJson(value)).digest("hex");
const warning =
  "Eligible items are fixed when this policy is approved. Refresh and approve the policy to include later collection changes. Policy changes, including disabling, apply to future grants only. Issued grants keep their original discount, expiry, eligible variants, approved costs and retained margin terms. No existing global discount code is changed. Enable only after approving actual target costs.";
type DatabaseResult = { data: unknown; error: unknown };
type RewardReadQuery = {
  eq(column: string, value: string): RewardReadQuery;
  maybeSingle(): PromiseLike<DatabaseResult>;
};
// Keep this private surface narrow while generated database types catch up.
// All RPC/table results remain unknown until the corresponding schema parses them.
type RewardDatabase = {
  from(table: "commerce_free_reward_policies" | "store_audit_log"): {
    select(columns: string): RewardReadQuery;
  };
  rpc(
    name: "resolve_commerce_free_reward_scope_v1" | "configure_commerce_free_reward_v1",
    args: Record<string, unknown>,
  ): PromiseLike<DatabaseResult>;
};
const rewardDatabase = supabaseAdmin as unknown as RewardDatabase;
const receiptSchema = z
  .object({ audit_id: z.string().uuid(), policy: freeRewardRecordSchema, replayed: z.boolean() })
  .strict();
type Receipt = z.infer<typeof receiptSchema>;
const auditSchema = z
  .object({
    id: z.string().uuid(),
    actor: z.string().uuid(),
    entity_id: z.string().uuid(),
    action: z.string(),
    entity: z.string(),
    idempotency_key: z.string(),
    omni_product_request: z.unknown(),
    after: z.unknown(),
  })
  .strict();
const sameUuid = (left: string, right: string) => left.toLowerCase() === right.toLowerCase();

async function read(source: string) {
  try {
    const { data, error } = await rewardDatabase
      .from("commerce_free_reward_policies")
      .select("*")
      .eq("source_product_id", source)
      .maybeSingle();
    if (error) throw error;
    return data === null ? null : freeRewardRecordSchema.parse(data);
  } catch {
    throw new FreeRewardError("FREE_REWARD_POLICY_UNAVAILABLE");
  }
}

// This private helper is called only after assertAdmin. It never approves costs.
async function resolveScope(actor: string, input: z.infer<typeof freeRewardScopeResolveSchema>) {
  let response: DatabaseResult;
  try {
    response = await rewardDatabase.rpc("resolve_commerce_free_reward_scope_v1", {
      p_actor: actor,
      p_source: input.source_product_id,
      p_scope: input.scope,
      p_currency: input.currency,
    });
  } catch {
    throw new FreeRewardError("FREE_REWARD_SCOPE_UNAVAILABLE");
  }
  if (response.error)
    throw new FreeRewardError(
      freeRewardErrorDetails(response.error, "FREE_REWARD_SCOPE_UNAVAILABLE").code,
    );
  const parsed = freeRewardScopeResolutionSchema.safeParse(response.data);
  if (!parsed.success) throw new FreeRewardError("FREE_REWARD_SCOPE_UNAVAILABLE");
  const result = parsed.data;
  // Bind the read response to the requested selectors/currency/source as well
  // as validating its complete internal identity/count envelope.
  if (
    canonicalJson({
      version: result.scope.version,
      product_ids: result.scope.product_ids,
      collection_ids: result.scope.collection_ids,
    }) !== canonicalJson(input.scope) ||
    result.targets.some(
      (target) =>
        target.currency !== input.currency || target.product_id === input.source_product_id,
    )
  ) {
    throw new FreeRewardError("FREE_REWARD_SCOPE_UNAVAILABLE");
  }
  return result;
}

export async function getFreeRewardPolicy(actor: string, raw: unknown) {
  await assertAdmin(actor);
  const input = freeRewardReadSchema.parse(raw);
  return read(input.source_product_id);
}

export async function resolveFreeRewardScope(actor: string, raw: unknown) {
  await assertAdmin(actor);
  return resolveScope(actor, freeRewardScopeResolveSchema.parse(raw));
}

function isExactDisable(policy: FreeRewardPolicy, current: FreeRewardPolicyRecord | null) {
  if (policy.enabled || !current) return false;
  const approved = freeRewardPolicyFromRecord(current);
  // Normalize null/omission only for this equality check, never in the signed
  // or database request. All arrays and approved numeric costs stay unchanged.
  return (
    canonicalJson({ ...policy, scope: policy.scope ?? null }) ===
    canonicalJson({ ...approved, enabled: false, scope: approved.scope ?? null })
  );
}

function validatedReceipt(
  raw: unknown,
  actor: string,
  source: string,
  policy: FreeRewardPolicy,
): Receipt {
  const parsed = receiptSchema.safeParse(raw);
  if (
    !parsed.success ||
    !sameUuid(parsed.data.policy.source_product_id, source) ||
    !sameUuid(parsed.data.policy.updated_by, actor) ||
    canonicalJson({
      ...freeRewardPolicyFromRecord(parsed.data.policy),
      scope: parsed.data.policy.scope,
    }) !== canonicalJson({ ...policy, scope: policy.scope ?? null })
  ) {
    throw new FreeRewardError("FREE_REWARD_CONFIRMATION_UNCERTAIN");
  }
  return parsed.data;
}

async function completedReceipt(source: string, receipt: Receipt) {
  let read_back: "verified" | "superseded" | "unavailable";
  try {
    const saved = await read(source);
    read_back =
      saved?.revision === receipt.policy.revision &&
      canonicalJson(saved) === canonicalJson(receipt.policy)
        ? "verified"
        : "superseded";
  } catch {
    // The original receipt remains useful when the current policy cannot be read.
    read_back = "unavailable";
  }
  return freeRewardPolicyResultSchema.parse({ state: "confirmed", ...receipt, read_back });
}

async function expiredReceipt(
  actor: string,
  source: string,
  expectedRevision: string | null,
  policy: FreeRewardPolicy,
  key: string,
) {
  const auditKey = `free-reward-policy:v1:${key}`;
  let response: DatabaseResult;
  try {
    response = await rewardDatabase
      .from("store_audit_log")
      .select("id,actor,action,entity,entity_id,idempotency_key,omni_product_request,after")
      .eq("idempotency_key", auditKey)
      .maybeSingle();
  } catch {
    throw new FreeRewardError("FREE_REWARD_CONFIRMATION_UNCERTAIN");
  }
  if (response.error) throw new FreeRewardError("FREE_REWARD_CONFIRMATION_UNCERTAIN");
  if (response.data === null) throw new FreeRewardError("confirm_token_expired");
  const parsed = auditSchema.safeParse(response.data);
  if (!parsed.success) throw new FreeRewardError("FREE_REWARD_CONFIRMATION_UNCERTAIN");
  const audit = parsed.data;
  // SQL serializes its typed UUID arguments canonically. Preserve the exact
  // JSON policy, including omitted/null scope and every approved evidence byte.
  const request = {
    source_product_id: source.toLowerCase(),
    expected_revision: expectedRevision?.toLowerCase() ?? null,
    policy,
  };
  if (
    !sameUuid(audit.actor, actor) ||
    !sameUuid(audit.entity_id, source) ||
    audit.action !== "mcp.admin_set_free_product_reward" ||
    audit.entity !== "commerce_free_reward_policies" ||
    audit.idempotency_key !== auditKey ||
    canonicalJson(audit.omni_product_request) !== canonicalJson(request)
  ) {
    throw new FreeRewardError("FREE_REWARD_IDEMPOTENCY_CONFLICT");
  }
  return completedReceipt(
    source,
    validatedReceipt(
      { audit_id: audit.id, policy: audit.after, replayed: true },
      actor,
      source,
      policy,
    ),
  );
}

export async function manageFreeRewardPolicy(actor: string, raw: unknown) {
  await assertAdmin(actor);
  const input = freeRewardCommandSchema.parse(raw);
  const blockers = freeRewardPolicyBlockers(input.policy);
  if (blockers.length)
    throw new FreeRewardError(
      blockers[0].startsWith("Target variants")
        ? "FREE_REWARD_DUPLICATE_TARGET"
        : "FREE_REWARD_COST_APPROVAL_REQUIRED",
    );
  const fingerprint = (revision: string | null) =>
    hash({
      source_product_id: input.source_product_id,
      policy: input.policy,
      expected_revision: revision,
    });

  if (!input.confirm_token) {
    if (input.expected_revision !== undefined || input.approval !== undefined)
      throw new Error("Preview must not include confirmation fields.");
    const current = await read(input.source_product_id);
    if (current?.scope && !input.policy.scope)
      throw new FreeRewardError("FREE_REWARD_SCOPE_REQUIRED");
    if (input.policy.scope && !isExactDisable(input.policy, current)) {
      const scope = input.policy.scope;
      const resolved = await resolveScope(
        actor,
        freeRewardScopeResolveSchema.parse({
          source_product_id: input.source_product_id,
          currency: input.policy.currency,
          scope: {
            version: scope.version,
            product_ids: scope.product_ids,
            collection_ids: scope.collection_ids,
          },
        }),
      );
      if (canonicalJson(scope) !== canonicalJson(resolved.scope))
        throw new FreeRewardError("FREE_REWARD_SCOPE_STALE");
    }
    const revision = current?.revision ?? null;
    return freeRewardPolicyResultSchema.parse({
      state: "preview",
      current,
      proposed: input.policy,
      expected_revision: revision,
      confirm_token: issueConfirmToken({
        actorId: actor,
        tool: TOOL,
        target: input.source_product_id,
        fingerprint: fingerprint(revision),
      }),
      warning,
    });
  }

  if (input.expected_revision === undefined) throw new Error("Preview revision required.");
  if (input.policy.enabled && input.approval !== "APPROVE REWARD COSTS")
    throw new Error("Explicit cost approval required.");
  const binding = {
    token: input.confirm_token,
    actorId: actor,
    tool: TOOL,
    target: input.source_product_id,
    fingerprint: fingerprint(input.expected_revision),
  };
  const verified = verifyConfirmToken(binding);
  if (!verified.ok) {
    if (verified.code !== "confirm_token_expired") throw new FreeRewardError(verified.code);
    // Expiry forbids a new mutation. A fully signed, exactly matching request
    // may only read the durable receipt created by its original nonce.
    const envelope = verifyConfirmTokenEnvelope(binding);
    if (!envelope.ok) throw new FreeRewardError(envelope.code);
    if (envelope.fingerprint !== binding.fingerprint)
      throw new FreeRewardError("confirm_token_stale");
    return expiredReceipt(
      actor,
      input.source_product_id,
      input.expected_revision,
      input.policy,
      hash({ actor, nonce: envelope.nonce }),
    );
  }

  // Do not read current membership/policy or re-resolve here. SQL checks an
  // exact durable receipt first, then locks/rechecks a genuinely new approval.
  let response: DatabaseResult;
  try {
    response = await rewardDatabase.rpc("configure_commerce_free_reward_v1", {
      p_actor: actor,
      p_source: input.source_product_id,
      p_expected: input.expected_revision,
      p_policy: input.policy,
      p_key: hash({ actor, nonce: verified.nonce }),
    });
  } catch {
    throw new FreeRewardError("FREE_REWARD_CONFIRMATION_UNCERTAIN");
  }
  if (response.error) throw new FreeRewardError(freeRewardErrorDetails(response.error).code);
  return completedReceipt(
    input.source_product_id,
    validatedReceipt(response.data, actor, input.source_product_id, input.policy),
  );
}
