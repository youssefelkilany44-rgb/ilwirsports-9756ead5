import {describe,it,expect} from "vitest";
import {describeMembershipIntentMoney,projectMembershipKpis} from "@/lib/membership-finance-read";

describe("membership finance read evidence",()=>{
  it("never presents the legacy active-plan-price sum as settled MRR",()=>{
    const legacy = projectMembershipKpis({active_plus:5,active_pro:2,mrr_cents:34800}) as any;
    expect(legacy.mrr_cents).toBeNull();
    expect(legacy.live_revenue_amount).toBe("—");
    expect(legacy.live_revenue_state).toBe("unavailable");
    expect(legacy.mrr_basis).toBe("reconciled_live_receipts");
    expect(()=>projectMembershipKpis(null)).toThrow("unavailable");
    expect(()=>projectMembershipKpis([])).toThrow("unavailable");
  });
  it("shows a live figure when the RPC evidences one, in its own currency",()=>{
    const live = projectMembershipKpis({live_revenue_cents:0,live_revenue_currency:"MYR",sandbox_members:4,grant_members:3}) as any;
    expect(live.live_revenue_amount).toBe("MYR 0.00");
    expect(live.live_revenue_state).toBe("known");
    expect(live.mrr_cents).toBe(0);
    const mixed = projectMembershipKpis({live_revenue_cents:null,live_revenue_currency:null}) as any;
    expect(mixed.live_revenue_amount).toBe("—");
    expect(mixed.mrr_cents).toBeNull();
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
