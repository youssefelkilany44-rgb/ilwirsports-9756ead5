import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, errorResult } from "./_admin";
import { customerBoostWithCreated, checkedCustomerResult } from "./_customer-read-contracts";
import {
  freeRewardReceiptReadSchema,
  freeRewardReceiptSchema,
} from "@/lib/store/free-reward-receipt";
import {
  readMyFreeRewardReceipt,
  type FreeRewardReceiptRpcClient,
} from "@/lib/store/free-reward-receipt.server";

const outputSchema = {
  active_boosts: z.array(customerBoostWithCreated),
  reward_points_balance: z.number().int(),
  free_product_reward: freeRewardReceiptSchema,
};

export default defineTool({
  name: "get_my_store_rewards_or_boosts",
  title: "Get my rewards and active boosts",
  description:
    "Return the signed-in user's own active XP boosts, complete authoritative reward points balance and account-bound free-product reward receipt. An optional claim order verifies whether the reward came from that claim or another claim. Grant availability does not verify cart eligibility. A reward receipt may be unavailable independently of points and boosts. This read never issues or redeems a reward.",
  inputSchema: freeRewardReceiptReadSchema.shape,
  outputSchema,
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (raw, ctx) => {
    if (!ctx.isAuthenticated() || !ctx.getUserId())
      return errorResult("Not authenticated", "unauthenticated");
    const input = freeRewardReceiptReadSchema.safeParse(raw);
    if (!input.success) return errorResult("Invalid reward claim context.", "invalid_request");
    const sb = supabaseForUser(ctx);
    const [{ data: boosts, error: boostsError }, { data: balance, error: balanceError }, receipt] =
      await Promise.all([
        sb
          .from("xp_boosts")
          .select("id, multiplier, source, expires_at, order_id, created_at")
          .eq("user_id", ctx.getUserId())
          .gt("expires_at", new Date().toISOString())
          .limit(1001),
        sb.rpc("get_my_reward_points_balance"),
        // Independent read failure/missing migration/timeout is represented in
        // this field. It cannot invent absence or discard a verified balance.
        readMyFreeRewardReceipt(sb as unknown as FreeRewardReceiptRpcClient, input.data),
      ]);
    if (boostsError || balanceError)
      return errorResult("Could not load your store rewards.", "store_read_failed");
    if ((boosts ?? []).length >= 1000)
      return errorResult("Too many active boosts to verify a complete result.", "report_too_large");
    return checkedCustomerResult(outputSchema, {
      active_boosts: boosts ?? [],
      reward_points_balance: balance,
      free_product_reward: receipt,
    });
  },
});
