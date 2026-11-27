import { describe, expect, it, vi } from "vitest";
import { applyBoundMembershipCharge, type ChargeEvidence } from "@/lib/membership-charge.server";

/** Preserve the original failure-reporting obligation after R4 replaces the
 * unsafe post-activation stamp with one atomic, mode-bound charge authority. */
const charge: ChargeEvidence = {
  mode: "sandbox", subscriptionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  chargeId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", reference: null,
  amountCents: 5000, currency: "MYR", occurredAt: "2026-11-25T00:00:00Z", status: "succeeded",
};
const valid = {state:"applied",phase:"renewal",user_id:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",tier:"pro",event_id:"hitpay:membership-charge-v2:sandbox:"+charge.chargeId};
describe("S-019 membership charge mode and reportable failures", () => {
  it("uses one bound atomic authority and returns its receipt", async () => {
    const rpc=vi.fn(async()=>({data:valid,error:null}));
    expect(await applyBoundMembershipCharge(charge,rpc)).toEqual(valid);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("apply_membership_charge_v2",expect.objectContaining({p_mode:"sandbox",p_subscription_id:charge.subscriptionId,p_charge_id:charge.chargeId,p_amount_cents:5000}));
  });
  it("returns a held or recorded failure without claiming activation", async () => {
    for(const state of ["held","failed_recorded"]){
      const result={state,reason:"mode_unverified"};
      expect(await applyBoundMembershipCharge(charge,async()=>({data:result,error:null}))).toEqual(result);
    }
  });
  it.each(["42501","42703"])("reports unverified atomic write (%s) rather than succeeding",async(code)=>{
    await expect(applyBoundMembershipCharge(charge,async()=>({data:null,error:{code}}))).rejects.toThrow("membership_charge_commit_unverified");
  });
  it("rejects an unrelated or malformed committed receipt",async()=>{
    await expect(applyBoundMembershipCharge(charge,async()=>({data:{...valid,event_id:"hitpay:membership-charge-v2:live:"+charge.chargeId},error:null}))).rejects.toThrow("membership_charge_result_unverified");
  });
});
