import {cancelBoundMembership,type PaidTier,type CancelSnapshot} from "./membership-payment-evidence";
export async function cancelMembershipAtPeriodEnd(actor:string,tier:PaidTier) {
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const {hitpayCancelRecurring}=await import("./membership-billing.functions");
  return cancelBoundMembership(actor,tier,{
    async snapshot(user,selectedTier) {
      const {data,error}=await (supabaseAdmin as any).rpc("membership_cancel_snapshot_v1",{p_user_id:user,p_tier:selectedTier});
      if(error) throw new Error("membership_cancel_unverified");
      return data as CancelSnapshot|null;
    },
    cancelProvider:hitpayCancelRecurring,
    async finalize(user,row) {
      const {data,error}=await (supabaseAdmin as any).rpc("membership_finalize_cancel_v1",{
        p_user_id:user,p_membership_id:row.id,p_tier:row.tier,p_recurring_id:row.recurring_billing_id,
        p_mode:row.payment_mode,p_updated_at:row.updated_at});
      return !error && data===true;
    },
  });
}
