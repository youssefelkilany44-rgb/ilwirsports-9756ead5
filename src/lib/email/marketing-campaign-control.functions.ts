import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
async function assertEmailAdmin(context:unknown){
 const {supabase,userId}=context as {userId:string;supabase:{rpc:(name:string,args:Record<string,unknown>)=>Promise<{data:unknown;error:unknown}>}};
 const admin=await supabase.rpc("has_role",{_user_id:userId,_role:"admin"});
 if(admin.error)throw new Error("role_check_failed");
 if(admin.data!==true){
  const superAdmin=await supabase.rpc("has_role",{_user_id:userId,_role:"super_admin"});
  if(superAdmin.error||superAdmin.data!==true)throw new Error("admin_required");
 }
 return userId;
}
export const listEmailCampaigns=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).inputValidator((d:unknown)=>z.object({limit:z.number().int().min(1).max(50).default(20)}).parse(d??{})).handler(async({context,data})=>{
 await assertEmailAdmin(context);
 const {listMarketingCampaignReceipts}=await import("@/lib/email/marketing-campaign-control.server");
 return listMarketingCampaignReceipts(data.limit);
});
export const cancelEmailCampaign=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((d:unknown)=>z.object({id:z.string().uuid(),confirm_token:z.string().max(512).optional()}).parse(d)).handler(async({context,data})=>{
 const actor=await assertEmailAdmin(context);
 const {cancelMarketingCampaign}=await import("@/lib/email/marketing-campaign-control.server");
 return cancelMarketingCampaign(actor,data.id,data.confirm_token);
});
