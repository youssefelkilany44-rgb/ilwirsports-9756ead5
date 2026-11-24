import {defineTool} from "@lovable.dev/mcp-js";
import {requireStaff,guardStaffError} from "./_staff";
import {jsonResult,errorResult} from "./_admin";
import {freeRewardReadSchema,freeRewardRecordSchema} from "@/lib/store/free-reward-policy";
export default defineTool({name:"admin_get_free_product_reward",title:"Read free-product reward policy",description:"Admin only. Read saved policy, revision and approved cost evidence; null means no policy. No change or activation.",inputSchema:freeRewardReadSchema.shape,outputSchema:{policy:freeRewardRecordSchema.nullable()},annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},handler:async(input,ctx)=>{const g=await requireStaff(ctx,["admin","super_admin"]);if(!g.ok)return guardStaffError(g);try{return jsonResult(await (await import("@/lib/store/free-reward-policy.server")).getFreeRewardPolicy(g.userId,input),"policy");}catch{return errorResult("Reward policy unavailable.","free_reward_policy_unavailable");}}});
