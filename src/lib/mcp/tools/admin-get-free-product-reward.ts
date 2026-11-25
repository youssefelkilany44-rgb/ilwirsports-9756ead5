import { defineTool } from "@lovable.dev/mcp-js";
import { requireStaff, guardStaffError } from "./_staff";
import { jsonResult, errorResult } from "./_admin";
import { freeRewardReadSchema, freeRewardRecordSchema } from "@/lib/store/free-reward-policy";

export default defineTool({
  name: "admin_get_free_product_reward",
  title: "Read free-product reward policy",
  description:
    "Admin/super_admin only. Read the saved revision, approved unit costs and evidence, and frozen product/collection scope. A null scope is the legacy explicit-variant mode; do not invent historical collection membership. A null policy means none is saved. Policy edits affect future grants only; issued terms remain fixed. Reading does not refresh scope, activate a policy, or publish catalog items.",
  inputSchema: freeRewardReadSchema.shape,
  outputSchema: { policy: freeRewardRecordSchema.nullable() },
  annotations: {
    readOnlyHint: true,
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
        ).getFreeRewardPolicy(guard.userId, input),
        "policy",
      );
    } catch {
      return errorResult("Reward policy unavailable.", "free_reward_policy_unavailable");
    }
  },
});
