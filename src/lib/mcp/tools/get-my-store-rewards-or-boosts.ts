import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, errorResult } from "./_admin";
import { customerBoostWithCreated, checkedCustomerResult } from "./_customer-read-contracts";
const outputSchema={active_boosts:z.array(customerBoostWithCreated),reward_points_balance:z.number().int()};
export default defineTool({
  name:"get_my_store_rewards_or_boosts",
  title:"Get my rewards and active boosts",
  description:"Return the signed-in user's own active XP boosts and complete reward points balance using the same authoritative balance RPC as the app.",
  inputSchema:{},outputSchema,
  annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
  handler:async(_input,ctx)=>{
    if(!ctx.isAuthenticated()||!ctx.getUserId())return errorResult("Not authenticated","unauthenticated");
    const sb=supabaseForUser(ctx);
    const [{data:boosts,error:boostsError},{data:balance,error:balanceError}]=await Promise.all([
      sb.from("xp_boosts").select("id, multiplier, source, expires_at, order_id, created_at")
        .eq("user_id",ctx.getUserId()).gt("expires_at",new Date().toISOString()).limit(1001),
      sb.rpc("get_my_reward_points_balance"),
    ]);
    if(boostsError||balanceError)return errorResult("Could not load your store rewards.","store_read_failed");
    if((boosts??[]).length>=1000)return errorResult("Too many active boosts to verify a complete result.","report_too_large");
    return checkedCustomerResult(outputSchema,{active_boosts:boosts??[],reward_points_balance:balance});
  },
});
