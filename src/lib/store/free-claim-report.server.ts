import {assertStaff,STORE_WRITE_ROLES} from "@/lib/staff-guard.server";
import {supabaseRuntimeDb} from "@/lib/hitpay-runtime.server";
import {freeClaimSummarySchema} from "./free-claim-report";
export async function readFreeClaimSummary(actor:string){
 await assertStaff(actor,STORE_WRITE_ROLES);
 const {data,error}=await supabaseRuntimeDb().rpc("admin_free_claim_summary_v1",{p_actor:actor});
 if(error!==null)throw new Error("Free claim report unavailable; check the approved migration.");
 return freeClaimSummarySchema.parse(data);
}
