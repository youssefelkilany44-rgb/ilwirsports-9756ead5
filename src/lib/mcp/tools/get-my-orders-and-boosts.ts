import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, errorResult } from "./_admin";
import { customerOrder,customerBoost,checkedCustomerResult } from "./_customer-read-contracts";
const outputSchema={orders:z.array(customerOrder).max(10),active_boosts:z.array(customerBoost),reward_points_balance:z.number().int()};
export default defineTool({
  name:"get_my_orders_and_boosts",
  title:"Ask ILWIR: my orders and boosts",
  description:"Return the signed-in player's ten most recent own orders, active XP boosts and authoritative reward-points balance.",
  inputSchema:{},outputSchema,
  annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
  handler:async(_input,ctx)=>{
    if(!ctx.isAuthenticated()||!ctx.getUserId())return errorResult("Please sign in first.","unauthenticated");
    const sb=supabaseForUser(ctx);
    const [{data:orders,error:ordersError},{data:boosts,error:boostsError},{data:balance,error:balanceError}]=await Promise.all([
      sb.from("orders").select("id, status, total_cents, currency, created_at, tracking_number")
        .eq("user_id",ctx.getUserId()).order("created_at",{ascending:false}).limit(10),
      sb.from("xp_boosts").select("id, multiplier, source, expires_at, order_id")
        .eq("user_id",ctx.getUserId()).gt("expires_at",new Date().toISOString()).limit(1001),
      sb.rpc("get_my_reward_points_balance"),
    ]);
    if(ordersError||boostsError||balanceError)return errorResult("Could not load your store activity.","store_read_failed");
    if((boosts??[]).length>=1000)return errorResult("Too many active boosts to verify a complete result.","report_too_large");
    return checkedCustomerResult(outputSchema,{orders:orders??[],active_boosts:boosts??[],reward_points_balance:balance});
  },
});
