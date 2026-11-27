import {describe,it,expect} from "vitest";
import {describeMembershipIntentMoney,projectMembershipKpis} from "@/lib/membership-finance-read";

describe("membership finance read evidence",()=>{
  it("never presents the legacy active-plan-price sum as settled MRR",()=>{
    expect(projectMembershipKpis({active_plus:5,active_pro:2,mrr_cents:34800})).toEqual({
      active_plus:5,active_pro:2,mrr_cents:null,mrr_basis:"unavailable_no_reconciled_recurring_payment_ledger"
    });
    expect(()=>projectMembershipKpis(null)).toThrow("unavailable");
    expect(()=>projectMembershipKpis([])).toThrow("unavailable");
  });
  it("keeps the recorded amount and sandbox provenance separate",()=>{
    expect(describeMembershipIntentMoney({amount_cents:1234,currency:"USD",payment_mode:"sandbox"})).toEqual({amount:"USD 12.34",mode:"sandbox"});
    expect(describeMembershipIntentMoney({amount_cents:100,currency:"MYR",payment_mode:"live"})).toEqual({amount:"MYR 1.00",mode:"live"});
  });
  it("does not guess currency, amount or original payment mode",()=>{
    for(const currency of [undefined,null,"myr",""]) expect(describeMembershipIntentMoney({amount_cents:100,currency,payment_mode:null})).toEqual({amount:"Unverified amount",mode:"unknown"});
    for(const amount_cents of [null,"100",NaN,-1,1.5]) expect(describeMembershipIntentMoney({amount_cents,currency:"MYR",payment_mode:"LIVE"})).toEqual({amount:"Unverified amount",mode:"unknown"});
  });
});
