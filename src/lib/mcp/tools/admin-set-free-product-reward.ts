import { defineTool } from "@lovable.dev/mcp-js";
import { requireStaff, guardStaffError } from "./_staff";
import { jsonResult, errorResult } from "./_admin";
import {
  freeRewardCommandSchema,
  freeRewardPolicyResultSchema,
} from "@/lib/store/free-reward-policy";
import { freeRewardErrorDetails } from "@/lib/store/free-reward-errors";

export default defineTool({
  name: "admin_set_free_product_reward",
  title: "Preview and confirm free-product reward policy",
  description:
    "Admin/super_admin only. Set a 5% or 10% account-bound free-to-paid reward, expiry, owner-approved whole-cent unit costs and positive margin floor. For product/collection selection, first call admin_resolve_free_product_reward_scope, retain its full scope unchanged, and supply exactly one numeric cost for every resolved variant in resolver order. Null/omitted scope is legacy explicit-variant mode only; an existing scoped policy cannot discard its scope. Preview first; confirm the exact proposed policy, expected revision and signed token, with APPROVE REWARD COSTS when enabling. Refreshing membership creates a new approval; issued grants keep their original discount, expiry, eligible variants, costs and margin floor. Disabling stops future grants only. To disable without re-expanding changed collections, copy all saved terms/scope exactly and change only enabled to false. No global code change or automatic activation. For an unknown result, retain the exact request and reconcile its receipt before another approval.",
  inputSchema: freeRewardCommandSchema.shape,
  outputSchema: { result: freeRewardPolicyResultSchema },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, ["admin", "super_admin"]);
    if (!guard.ok) return guardStaffError(guard);
    try {
      return jsonResult(
        await (
          await import("@/lib/store/free-reward-policy.server")
        ).manageFreeRewardPolicy(guard.userId, input),
        "result",
      );
    } catch (error) {
      const detail = freeRewardErrorDetails(error);
      return errorResult(detail.message, detail.code);
    }
  },
});
