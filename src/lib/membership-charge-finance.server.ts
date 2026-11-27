import type {SupabaseClient} from "@supabase/supabase-js";
import {projectMembershipChargeFinance,type MembershipChargeFinance} from "./membership-charge-finance";
/** Admin-only caller must authorize before invoking the service-role read.
 * Missing v2 schema or truncated evidence is unavailable, never a zero receipt total.
 */
export async function readMembershipChargeFinance(sb:SupabaseClient,now=new Date()):Promise<MembershipChargeFinance>{
 try{
  const to=now.toISOString(),from=new Date(now.getTime()-30*86400000).toISOString();
  const {data,error,count}=await sb.from("membership_charge_receipts_v2")
   .select("payment_mode,charge_id,intent_id,currency,amount_cents,paid_at,phase,event_id",{count:"exact"})
   .gte("paid_at",from).lt("paid_at",to).order("paid_at",{ascending:true}).order("payment_mode",{ascending:true}).order("charge_id",{ascending:true}).limit(1000);
  if(error)throw Error("charge_receipt_read_failed");
  return projectMembershipChargeFinance(data,count,from,to);
 }catch{return {state:"unavailable",reason:"charge_receipt_read_unavailable"};}
}
