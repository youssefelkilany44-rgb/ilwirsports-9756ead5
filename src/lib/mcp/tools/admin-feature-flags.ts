import { defineTool } from "@lovable.dev/mcp-js";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  setFeatureFlags,
  type FeatureFlagWrite,
} from "@/lib/feature-flags.functions";
import {
  errorResult,
  guardError,
  jsonResult,
  requireAdmin,
  supabaseServiceRole,
} from "./_admin";
import {isOrderReadTimestamp} from "@/lib/store/order-read-timestamp";
import { logAdminMutation } from "./_admin-audit";
import { requestMatchesStaffContext } from "./_admin-pulse";
import {
  fingerprintConfirmState,
  issueConfirmToken,
  redeemConfirmTokens,
} from "./_confirm-token";

const TOOL_NAME = "admin_feature_flags";
const A31_PROMO_KEY = "store_early_access_promo";
const A31_PROMO_POLICY = {
  key: A31_PROMO_KEY,
  default_enabled: false,
  effect: "Show verified members' Early Access promotional messaging on Store and membership pages only.",
  unaffected: "Checkout member eligibility, publication, price, stock and existing orders remain governed by separate backend rules.",
  rollout_dependency: "Agent 2 A31 storefront UI must be integrated and deployed by Agent 5; a flag row alone does not prove live behavior.",
};

const persistedFlag=z.object({key:z.string().min(1).max(64),enabled:z.boolean(),status:z.string().max(64),title:z.string().nullable(),message:z.string().nullable(),updated_at:z.string().refine(isOrderReadTimestamp),updated_by:z.string().uuid().nullable()}).strict();
const listPage=z.object({limit:z.number().int().min(1).max(100).default(100),after_key:z.string().min(1).max(64).optional()}).strict();
const FlagRowSchema = z.object({
  key: z.string().trim().min(1).max(64),
  enabled: z.boolean().optional(),
  status: z.enum(["coming_soon", "maintenance"]).optional(),
  title: z.string().max(160).nullable().optional(),
  message: z.string().max(500).nullable().optional(),
});

export default defineTool({
  name: TOOL_NAME,
  title: "ILWIR Admin: feature flags (list & preview/confirm set)",
  description:
    "Admin-only feature flag tool. 'list' reads current feature_flags rows and exposes known A31 store_early_access_promo policy (missing row means OFF). 'set' uses actor-bound preview -> single-use confirm_token, delegates through the existing setFeatureFlags service and records audit. A31 is promotional visibility only; product eligibility, quotes, payment and publication are never changed.",
  inputSchema: {
    action: z
      .enum(["list", "set"])
      .describe("Whether to 'list' current feature flags or 'set' one or more flags."),
    reason: z
      .string()
      .trim()
      .min(8)
      .max(500)
      .describe("Audit reason (8-500 chars) recorded in MCP telemetry and store_audit_log."),
    key: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .optional()
      .describe("Single feature flag key when setting one flag."),
    enabled: z.boolean().optional(),
    status: z.enum(["coming_soon", "maintenance"]).optional(),
    title: z.string().max(160).nullable().optional(),
    message: z.string().max(500).nullable().optional(),
    flags: z
      .array(FlagRowSchema)
      .min(1)
      .max(50)
      .optional()
      .describe("Batch of feature flag writes (1-50 items) when setting multiple flags."),
    confirm_token: z
      .string()
      .max(512)
      .optional()
      .describe("Confirmation token returned by a prior preview call for the exact same flag update."),
    trace_id: z.string().max(120).optional(),
    limit:z.number().int().min(1).max(100).optional().describe("List only: explicit page size (1-100). Without limit or cursor, return the complete legacy list or an error."),
    after_key:listPage.shape.after_key.describe("List only: exclusive continuation key from the preceding page."),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async (input, ctx) => {
    if (!requestMatchesStaffContext(ctx)) {
      return errorResult(
        "The authenticated MCP identity does not match the active request.",
        "auth_context_mismatch",
      );
    }
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);

    if (input.action === "list") {
      try {
        const sb = supabaseServiceRole();
        const pageRequested=input.limit!==undefined||input.after_key!==undefined;
        const page=listPage.parse({limit:input.limit,after_key:input.after_key});
        const after_key=page.after_key;
        const limit=pageRequested?page.limit:1000;
        const requestedRows=pageRequested?limit+1:limit;
        let query=sb.from("feature_flags").select("key, enabled, status, title, message, updated_at, updated_by",{count:"exact"}).order("key",{ascending:true}).limit(requestedRows);
        if(after_key!==undefined)query=query.gt("key",after_key);
        const {data,error,count}=await query;
        if(error!==null)return errorResult("Could not load feature flags.","feature_flags_read_failed");
        const parsed=persistedFlag.array().max(requestedRows).safeParse(data);
        if(!parsed.success||typeof count!=="number"||!Number.isSafeInteger(count)||count<0||parsed.data.length!==Math.min(count,requestedRows)||new Set(parsed.data.map(r=>r.key)).size!==parsed.data.length||parsed.data.some(r=>r.key===after_key))
          return errorResult("Could not verify feature flag page.","backend_contract_error");
        if(!pageRequested&&parsed.data.length!==count)return errorResult("Complete flag list exceeds the bounded legacy read. Request explicit pages with limit and after_key.","complete_list_unavailable");
        const flags=parsed.data.slice(0,limit),has_more=parsed.data.length>limit;
        // The A31 policy is a separate current read so an omitted page is
        // never mistaken for a missing row/default OFF.
        const policy=await sb.from("feature_flags").select("key,enabled").eq("key",A31_PROMO_KEY).maybeSingle();
        if(policy.error!==null)return errorResult("Could not verify early access policy.","feature_flags_read_failed");
        const policyRow=z.object({key:z.literal(A31_PROMO_KEY),enabled:z.boolean()}).strict().nullable().parse(policy.data);
        return jsonResult({ok:true,action:"list",flags,count:flags.length,
          has_more,next_after_key:has_more?flags[flags.length-1].key:null,
          source:"feature_flags",note:"Persisted flags only; pages and separate policy read are not a rollout or transactional snapshot.",
          available_policy_controls:[{...A31_PROMO_POLICY,configured:policyRow!==null,current_enabled:policyRow?.enabled===true}]});

      } catch {
        return errorResult("Could not load feature flags.","feature_flags_read_failed");
      }
    }

    if(input.limit!==undefined||input.after_key!==undefined)return errorResult("Pagination is available only for list.","invalid_input");

    const flags: FeatureFlagWrite[] =
      input.flags && input.flags.length > 0
        ? input.flags
        : input.key
          ? [
              {
                key: input.key,
                ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
                ...(input.status !== undefined ? { status: input.status } : {}),
                ...(input.title !== undefined ? { title: input.title } : {}),
                ...(input.message !== undefined ? { message: input.message } : {}),
              },
            ]
          : [];

    if (flags.length === 0) {
      return errorResult(
        "set requires either 'key' or a non-empty 'flags' array.",
        "invalid_input",
      );
    }

    const targetId = `feature_flags:${flags.map((f) => f.key).sort().join(",")}`;
    const previewPayload = {
      action: "set" as const,
      flags,
      reason: input.reason,
    };
    const fingerprint = fingerprintConfirmState(previewPayload);

    if (!input.confirm_token) {
      const confirm_token = issueConfirmToken({
        actorId: guard.userId,
        tool: TOOL_NAME,
        target: targetId,
        fingerprint,
      });
      return jsonResult({
        mode: "preview",
        requires_confirmation: true,
        action: "set",
        target_id: targetId,
        reason: input.reason,
        preview: previewPayload,
        policy_context: flags.some((f) => f.key === A31_PROMO_KEY) ? A31_PROMO_POLICY : null,
        confirm_token,
        next_action:
          "Re-call admin_feature_flags with the exact same parameters and confirm_token to apply the feature flag changes.",
      });
    }

    const sb = supabaseServiceRole();
    const redeemed = await redeemConfirmTokens(sb, {
      actorId: guard.userId,
      tool: TOOL_NAME,
      entries: [{ token: input.confirm_token, target: targetId, fingerprint }],
    });
    if (!redeemed.ok) {
      return errorResult(
        `Feature flag update refused (${redeemed.code}). Request a fresh preview before confirming.`,
        redeemed.code,
      );
    }

    const traceId = input.trace_id ?? randomUUID();
    try {
      const result = await setFeatureFlags({
        data: { flags },
      });

      // The write has succeeded from here on; an audit failure must not be reported as failure.
      let auditFailed = false;
      try {
        await logAdminMutation(sb, guard.userId, "feature_flags.set", {
          tool: TOOL_NAME,
          table: "feature_flags",
          traceId,
          rowCount: flags.length,
          patch: { flags },
          extra: {
            reason: input.reason,
            keys: flags.map((f) => f.key),
          },
        });
      } catch {
        auditFailed = true;
      }

      return jsonResult({
        ok: true,
        mode: "confirmed",
        action: "set",
        flags,
        reason: input.reason,
        trace_id: traceId,
        audit_failed: auditFailed,
        result,
        policy_context: flags.some((f) => f.key === A31_PROMO_KEY) ? A31_PROMO_POLICY : null,
      });
    } catch (err: any) {
      return errorResult(
        err?.message || "Feature flag update failed.",
        "feature_flags_write_failed",
      );
    }
  },
});
