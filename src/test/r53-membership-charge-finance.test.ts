import {describe,it,expect,vi} from "vitest";
import {projectMembershipChargeFinance} from "@/lib/membership-charge-finance";
import {readMembershipChargeFinance} from "@/lib/membership-charge-finance.server";
const from="2026-10-28T00:00:00Z",to="2026-11-27T00:00:00Z",intent="11111111-1111-4111-8111-111111111111",charge="22222222-2222-4222-8222-222222222222";
const row={payment_mode:"live",charge_id:charge,intent_id:intent,currency:"MYR",amount_cents:1200,paid_at:from,phase:"initial",event_id:"hitpay:membership-initial:"+intent};
const renewal={...row,charge_id:"33333333-3333-4333-8333-333333333333",phase:"renewal",event_id:"hitpay:membership-charge-v2:live:33333333-3333-4333-8333-333333333333",amount_cents:1400};
const sandbox={...renewal,payment_mode:"sandbox",event_id:"hitpay:membership-charge-v2:sandbox:33333333-3333-4333-8333-333333333333"};
describe("committed membership charge finance",()=>{
 it("aggregates initial and renewal live receipts but not sandbox, MRR or net",()=>{
  expect(projectMembershipChargeFinance([row,renewal,sandbox],3,from,to)).toMatchObject({state:"available",rows:[{currency:"MYR",initial_charges:1,renewal_charges:1,gross_recorded_cents:2600}],excluded_sandbox_charges:1,mrr_cents:null,net_revenue_cents:null});
 });
 it("refuses incomplete, duplicate, inconsistent or out-of-range receipts",()=>{
  for(const rows of [[row,row],[{...row,event_id:"unverified"}],[{...row,paid_at:to}],[{...row,amount_cents:-1}],[{...row,payment_mode:"unknown"}]])expect(()=>projectMembershipChargeFinance(rows,rows.length,from,to)).toThrow();
  expect(()=>projectMembershipChargeFinance([row],2,from,to)).toThrow("incomplete");
 });
 it("does not combine currencies or return charge identifiers",()=>{
  const r=projectMembershipChargeFinance([row,{...renewal,currency:"USD"}],2,from,to);
  expect(r).toMatchObject({rows:[{currency:"MYR",gross_recorded_cents:1200},{currency:"USD",gross_recorded_cents:1400}]});
  expect(JSON.stringify(r)).not.toContain(charge);
 });
 it("uses exact count and paid time bounds; absent schema fails unavailable",async()=>{
  const q:any={};for(const method of ["select","gte","lt","order"])q[method]=vi.fn(()=>q);
  q.limit=vi.fn(async()=>({data:[row],error:null,count:1}));
  const sb:any={from:vi.fn(()=>q)};
  expect(await readMembershipChargeFinance(sb,new Date(to))).toMatchObject({state:"available"});
  expect(sb.from).toHaveBeenCalledWith("membership_charge_receipts_v2");
  expect(q.gte).toHaveBeenCalledWith("paid_at",new Date(from).toISOString());
  expect(q.lt).toHaveBeenCalledWith("paid_at",new Date(to).toISOString());
  q.limit.mockResolvedValueOnce({data:null,error:{code:"42P01"},count:null});
  expect(await readMembershipChargeFinance(sb,new Date(to))).toEqual({state:"unavailable",reason:"charge_receipt_read_unavailable"});
 });
});
