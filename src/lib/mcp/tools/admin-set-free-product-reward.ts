import { defineTool } from "@lovable.dev/mcp-js";
import { requireStaff, guardStaffError } from "./_staff";
import { jsonResult, errorResult } from "./_admin";
import {
  freeRewardCommandSchema,
  freeRewardPolicyResultSchema,
} from "@/lib/store/free-reward-policy";
export default defineTool({
  name: "admin_set_free_product_reward",
  title: "Preview and confirm free-product reward policy",
  description:
    "Admin only. Set 5% or 10% account-bound free-to-paid reward, expiry, explicit target variant costs and positive margin floor. Preview first; confirm exact policy, revision and token with explicit owner cost approval when enabling. Policy changes apply to future grants only. Issued grants retain their original discount, expiry, eligible variants, approved costs and retained margin terms. Disabling stops future grants without changing issued terms. No global code changes or automatic activation.",
  inputSchema: freeRewardCommandSchema.shape,
  outputSchema: { result: freeRewardPolicyResultSchema },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async (input, ctx) => {
    const g = await requireStaff(ctx, ["admin", "super_admin"]);
    if (!g.ok) return guardStaffError(g);
    try {
      return jsonResult(
        await (
          await import("@/lib/store/free-reward-policy.server")
        ).manageFreeRewardPolicy(g.userId, input),
        "result",
      );
    } catch {
      return errorResult(
        "Reward policy operation refused. Refresh and reconcile any audit receipt.",
        "free_reward_policy_failed",
      );
    }
  },
});
