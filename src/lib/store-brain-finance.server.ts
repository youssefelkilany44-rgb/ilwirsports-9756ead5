import {supabaseAdmin} from "@/integrations/supabase/client.server";
import {assertAdmin} from "@/lib/staff-guard.server";
import {malaysiaWeekWindows,projectStoreBrainFinance,type BrainFinanceReport} from "./store-brain-finance";

/** One bounded PostgreSQL statement for both comparison windows. */
export async function readStoreBrainFinance(actorId:string,weeksAgo:number,now=new Date()):Promise<BrainFinanceReport>{
  await assertAdmin(actorId);
  const window=malaysiaWeekWindows(weeksAgo,now);
  const {data,error}=await supabaseAdmin.rpc("store_merchandise_sales_snapshot_v1" as never,
    {p_from:window.previousStart,p_to:window.end} as never);
  if(error!==null)throw new Error("finance_source_unavailable");
  return projectStoreBrainFinance(data,window);
}
