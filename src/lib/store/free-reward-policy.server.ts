import { createHash } from "node:crypto";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertAdmin } from "@/lib/staff-guard.server";
import { issueConfirmToken, verifyConfirmToken } from "@/lib/mcp/tools/_confirm-token";
import { canonicalJson } from "@/lib/store/mutation-protocol.server";
import {
  freeRewardCommandSchema,
  freeRewardRecordSchema,
  freeRewardPolicyResultSchema,
  freeRewardPolicyBlockers,
  freeRewardReadSchema,
} from "./free-reward-policy";
const TOOL = "admin_set_free_product_reward";
const hash = (x: unknown) => createHash("sha256").update(canonicalJson(x)).digest("hex");
async function read(source: string) {
  const { data, error } = await (supabaseAdmin as any)
    .from("commerce_free_reward_policies")
    .select("*")
    .eq("source_product_id", source)
    .maybeSingle();
  if (error) throw new Error("Reward policy unavailable.");
  return data === null ? null : freeRewardRecordSchema.parse(data);
}
export async function getFreeRewardPolicy(actor: string, raw: unknown) {
  await assertAdmin(actor);
  const input = freeRewardReadSchema.parse(raw);
  return read(input.source_product_id);
}
export async function manageFreeRewardPolicy(actor: string, raw: unknown) {
  await assertAdmin(actor);
  const input = freeRewardCommandSchema.parse(raw);
  const blockers = freeRewardPolicyBlockers(input.policy);
  if (blockers.length) throw new Error(blockers.join(" "));
  const fp = (revision: string | null) =>
    hash({
      source_product_id: input.source_product_id,
      policy: input.policy,
      expected_revision: revision,
    });
  if (!input.confirm_token) {
    if (input.expected_revision !== undefined || input.approval !== undefined)
      throw new Error("Preview must not include confirmation fields.");
    const current = await read(input.source_product_id),
      revision = current?.revision ?? null;
    return freeRewardPolicyResultSchema.parse({
      state: "preview",
      current,
      proposed: input.policy,
      expected_revision: revision,
      confirm_token: issueConfirmToken({
        actorId: actor,
        tool: TOOL,
        target: input.source_product_id,
        fingerprint: fp(revision),
      }),
      warning:
        "Policy changes, including disabling, apply to future grants only. Issued grants keep their original discount, expiry, eligible variants, approved costs and retained margin terms. No existing global discount code is changed. Enable only after approving actual target costs.",
    });
  }
  if (input.expected_revision === undefined) throw new Error("Preview revision required.");
  if (input.policy.enabled && input.approval !== "APPROVE REWARD COSTS")
    throw new Error("Explicit cost approval required.");
  const verified = verifyConfirmToken({
    token: input.confirm_token,
    actorId: actor,
    tool: TOOL,
    target: input.source_product_id,
    fingerprint: fp(input.expected_revision),
  });
  if (!verified.ok) throw new Error(verified.code);
  const { data, error } = await (supabaseAdmin as any).rpc("configure_commerce_free_reward_v1", {
    p_actor: actor,
    p_source: input.source_product_id,
    p_expected: input.expected_revision,
    p_policy: input.policy,
    p_key: hash({ actor, nonce: verified.nonce }),
  });
  if (error)
    throw new Error(
      "Reward policy confirmation refused; reconcile the audit receipt before retrying.",
    );
  const receipt = z
    .object({ audit_id: z.string().uuid(), policy: freeRewardRecordSchema, replayed: z.boolean() })
    .parse(data);
  let read_back: "verified" | "superseded" | "unavailable" = "unavailable";
  try {
    const saved = await read(input.source_product_id);
    read_back =
      saved?.revision === receipt.policy.revision &&
      canonicalJson(saved) === canonicalJson(receipt.policy)
        ? "verified"
        : "superseded";
  } catch {}
  return freeRewardPolicyResultSchema.parse({ state: "confirmed", ...receipt, read_back });
}
