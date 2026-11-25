import { defineTool } from "@lovable.dev/mcp-js";
import { requireStaff, guardStaffError } from "./_staff";
import { jsonResult, errorResult } from "./_admin";
import {
  freeRewardScopeResolveSchema,
  freeRewardScopeResolutionSchema,
} from "@/lib/store/free-reward-policy";
import { freeRewardErrorDetails } from "@/lib/store/free-reward-errors";

export default defineTool({
  name: "admin_resolve_free_product_reward_scope",
  title: "Resolve eligible reward products and collections",
  description:
    "Admin/super_admin only. Read the complete eligible variant union for exact existing product and collection IDs in a free-product reward policy. Returns a bounded scope snapshot, SQL catalog revision, original product/collection identities, current labels/prices and unknown unit costs (null). More than 50 eligible variants is refused, never truncated. Do not infer costs from selling prices. Resolution does not approve a policy or publish any product/collection. Review every cost, then preview and explicitly confirm admin_set_free_product_reward with this full scope. Existing issued rewards keep their approved scope; membership is not re-expanded at redemption.",
  inputSchema: freeRewardScopeResolveSchema.shape,
  outputSchema: { result: freeRewardScopeResolutionSchema },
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
      const { resolveFreeRewardScope } = await import("@/lib/store/free-reward-policy.server");
      return jsonResult(await resolveFreeRewardScope(guard.userId, input), "result");
    } catch (error) {
      const detail = freeRewardErrorDetails(error, "FREE_REWARD_SCOPE_UNAVAILABLE");
      return errorResult(detail.message, detail.code);
    }
  },
});
