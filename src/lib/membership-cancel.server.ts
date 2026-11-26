import {cancelBoundMembership,type PaidTier,type CancelSnapshot} from "./membership-payment-evidence";
export async function cancelMembershipAtPeriodEnd(actor:string,tier:PaidTier,expected?:{recurringId?:string;mode?:"sandbox"|"live"}) {
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const {hitpayCancelRecurring}=await import("./membership-billing.functions");
  return cancelBoundMembership(actor,tier,{
    async snapshot(user,selectedTier){
      const {data,error}=await (supabaseAdmin as any).rpc("membership_begin_cancel_v2",{
        p_user_id:user,p_tier:selectedTier,p_expected_subscription:expected?.recurringId??null,
        p_expected_mode:expected?.mode??null});
      if(error)throw Error("membership_cancel_unverified");
      return data as CancelSnapshot|null;
    },
    cancelProvider:hitpayCancelRecurring,
    async finalize(user,row){
      const {data,error}=await (supabaseAdmin as any).rpc("membership_finalize_cancel_v2",{
        p_user_id:user,p_operation_id:row.operation_id,p_subscription_id:row.recurring_billing_id,p_mode:row.payment_mode});
      return !error&&data===true;
    },
  },expected);
}
