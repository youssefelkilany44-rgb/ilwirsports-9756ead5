import type { UnverifiedRpcResponse } from "@/lib/rpc-response";
import {supabaseAdmin} from "@/integrations/supabase/client.server";
import {fingerprintConfirmState,issueConfirmToken,redeemConfirmTokens} from "@/lib/mcp/tools/_confirm-token";

export async function listMarketingCampaignReceipts(limit=20){
 const bound=Math.min(50,Math.max(1,limit));
 const c=await supabaseAdmin.from("notification_campaigns").select("id,title,status,scheduled_for,created_at,recipient_count,sent_count,skipped_count,error").eq("campaign_type","marketing_email").order("created_at",{ascending:false}).limit(bound);
 if(c.error||!c.data)throw new Error("marketing_campaign_read_unavailable");
 const p=await supabaseAdmin.from("omni_marketing_email_policy" as never).select("enabled").eq("id",true).maybeSingle();
 const ids=c.data.map(x=>x.id);
 let rows:Array<{campaign_id:string;approved_count:number;cursor_pos:number;accepted:number;skipped:number;failed:number;ambiguous:number;lease_until:string|null}>=[];
 if(ids.length){
  const r=await supabaseAdmin.from("omni_marketing_email_approvals" as never).select("campaign_id,approved_count,cursor_pos,accepted,skipped,failed,ambiguous,lease_until").in("campaign_id",ids);
  if(r.error||!r.data)throw new Error("marketing_campaign_receipt_unavailable");
  rows=r.data as unknown as typeof rows;
 }
 return {activation:process.env.ILWIR_OMNI_EMAIL_CAMPAIGNS_ENABLED==="1"&&!p.error&&(p.data as {enabled?:boolean}|null)?.enabled===true?"enabled" as const:"disabled" as const,
  basis:"provider_acceptance_not_inbox_delivery" as const,campaigns:c.data.map(x=>{
   const r=rows.find(y=>y.campaign_id===x.id);
   return {id:x.id,title:x.title,status:x.status,scheduled_for:x.scheduled_for,created_at:x.created_at,approved_recipients:r?.approved_count??null,processed:r?.cursor_pos??null,provider_accepted:r?.accepted??null,skipped:r?.skipped??null,failed:r?.failed??null,ambiguous:r?.ambiguous??null,lease_pending:Boolean(r?.lease_until),inbox_delivered:null,receipt_state:r?"recorded" as const:"unapproved" as const};
  })};
}
export async function cancelMarketingCampaign(actorId:string,id:string,confirmToken?:string|null){
 const r=await supabaseAdmin.from("notification_campaigns").select("id,title,status,updated_at").eq("id",id).eq("campaign_type","marketing_email").maybeSingle();
 if(r.error||!r.data)throw new Error("marketing_campaign_not_found");
 if(!["queued","sending"].includes(r.data.status))throw new Error("marketing_campaign_not_cancellable");
 // A changed approval, status or progress invalidates the token.
 const tool="marketing_email_cancel",fingerprint=fingerprintConfirmState(r.data);
 if(!confirmToken)return {mode:"preview" as const,id,status:r.data.status,title:r.data.title,confirm_token:issueConfirmToken({actorId,tool,target:id,fingerprint})};
 const redeemed=await redeemConfirmTokens(supabaseAdmin as never,{actorId,tool,entries:[{token:confirmToken,target:id,fingerprint}]});
 if(!redeemed.ok)throw new Error("campaign_confirmation_"+redeemed.code);
  const result: UnverifiedRpcResponse = await supabaseAdmin.rpc(
    "omni_cancel_marketing_email_campaign" as never,
    { p_id: id, p_actor: actorId, p_version: r.data.updated_at } as never,
  );
 if(result.error||!result.data)throw new Error("marketing_cancel_unavailable");
 return {mode:"confirmed" as const,receipt:result.data as {state:string;in_flight_outcome_pending?:boolean}};
}
