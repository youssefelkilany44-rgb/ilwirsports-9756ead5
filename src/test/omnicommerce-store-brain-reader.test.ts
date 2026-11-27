import {describe,it,expect,vi,beforeEach} from "vitest";
const {db,loadFeedItems,readStoreBrainFinance,reads,fixture}=vi.hoisted(()=>{
 const reads:Array<{table:string;columns:string;from:number;to:number}>=[];const fixture={brokenLineRead:false,foreignLine:false,financeUnavailable:false,deny:false};
 const current=[
  {id:"e1",event:"checkout_start",mode:"live",amount_cents:1000,currency:"MYR"},
  {id:"e2",event:"payment_success",mode:"live",amount_cents:1000,currency:"MYR"},
  {id:"e3",event:"payment_success",mode:"live",amount_cents:300,currency:"USD"},
 ];
 const rows:Record<string,unknown[]>={store_events:current,analytics_events:[{id:"a1",name:"product_view",props:{mode:"live"}},{id:"a2",name:"cart_add",props:{mode:"sandbox"}}],
  orders:[{id:"o1",status:"delivered",payment_mode:"live",currency:"MYR"},{id:"o2",status:"paid",payment_mode:"free",currency:"MYR"},{id:"o3",status:"shipped",payment_mode:"live",currency:"USD"}],
  order_items:[{id:"l1",order_id:"o1",product_title:"Kit",quantity:2,unit_price_cents:500,product_variants:{product_id:"p1"}},{id:"l2",order_id:"o2",product_title:"Kit",quantity:3,unit_price_cents:0,product_variants:{product_id:"p1"}},{id:"l3",order_id:"o3",product_title:"Kit",quantity:1,unit_price_cents:300,product_variants:{product_id:"p1"}}],
  products:[{id:"p1",title:"Kit",slug:"kit",price_cents:500}],wishlists:[]};
 const db={from(table:string){
  let columns="",prior=false;
  const data=()=>table==="order_items"&&fixture.foreignLine?[{id:"foreign",order_id:"foreign",product_title:"Private",quantity:1,unit_price_cents:10,product_variants:{product_id:"p1"}}]:table==="store_events"&&prior?[{id:"e0",event:"payment_success",mode:"live",amount_cents:500,currency:"MYR"}]:rows[table]??[];
  const builder:any={select(s:string){columns=s;return builder;},in(){return builder;},eq(k:string,v:string){if(k==="event"&&v==="payment_success")prior=true;return builder;},is(){return builder;},gte(){return builder;},lt(){return builder;},or(){return builder;},order(){return builder;},limit(){return builder;},
   range(from:number,to:number){reads.push({table,columns,from,to});return Promise.resolve(fixture.brokenLineRead&&table==="order_items"?{data:null,error:{message:"failed"},count:null}:{data:data().slice(from,from+1),error:null,count:data().length});},
   then(resolve:(x:unknown)=>unknown){return Promise.resolve({data:data(),error:null,count:data().length}).then(resolve);}};
  return builder;
 }};
 return {db,reads,fixture,loadFeedItems:vi.fn(async()=>({error:null,items:[],skipped:[]})),readStoreBrainFinance:vi.fn(async()=>{if(fixture.financeUnavailable)throw Error("private finance error");return {state:"empty",window:{start:"2026-11-23T00:00:00Z",end:"2026-11-24T00:00:00Z",previousStart:"2026-11-16T00:00:00Z",previousEnd:"2026-11-17T00:00:00Z",timezone:"Asia/Kuala_Lumpur"},statement_at:"2026-11-27T02:00:00Z",rows:[],source_order_count:0,excluded:{sandbox:0,free:0,mixed:0,entitlement:0,unclassified:0,unpaid:0},money_basis:"captured_payment_ledger_confirmed_refunds_not_bank_payout",period_basis:"order_created_at_comparable_myt_weeks_current_ledger_snapshot",profit_cents:null,repeat_account_buyers:null,unavailable_metrics_reason:"historical_costs_and_account_identity_not_attested_by_v1"};})};
});
vi.mock("@/lib/staff-guard.server",()=>({assertAdmin:vi.fn(async()=>{if(fixture.deny)throw Error("Forbidden");return ["admin"];})}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:db}));
vi.mock("@/lib/store-feed.server",()=>({loadFeedItems}));
vi.mock("@/lib/store-brain-finance.server",()=>({readStoreBrainFinance}));
import {readStoreBrainInsights} from "@/lib/store-brain-insights.server";
describe("shared Store Brain reader",()=>{
 beforeEach(()=>{reads.length=0;Object.assign(fixture,{brokenLineRead:false,foreignLine:false,financeUnavailable:false,deny:false});});
 it("reads complete paginated first-party sources, real order-item variant projection and separate currencies",async()=>{
  const r=await readStoreBrainInsights("verified-admin",0,new Date("2026-11-27T02:00:00Z"));
  expect(r.kpi.revenueCents).toBeNull();expect(r.kpi.paidOrders).toBe(2);expect(r.kpi.addToCart).toBe(0);
  expect(r.eventMoney.rows.map(x=>[x.currency,x.valueCents])).toEqual([["MYR",1000],["USD",300]]);
  expect(r.topProducts.map(x=>[x.kind,x.currency,x.units,x.revenueCents])).toEqual([["free",null,3,0],["paid","MYR",2,1000],["paid","USD",1,300]]);
  expect(reads.filter(x=>x.table==="order_items").map(x=>x.from)).toEqual([0,1,2]);
  expect(reads.find(x=>x.table==="order_items")?.columns).toContain("product_variants!order_items_variant_id_fkey(product_id)");
  expect(r.lowPerformers).toEqual([]);
 });
 it("denies an unauthorized actor before reading any source",async()=>{fixture.deny=true;await expect(readStoreBrainInsights("not-admin",0)).rejects.toThrow("Forbidden");expect(reads).toEqual([]);});
 it("rejects foreign order line evidence",async()=>{fixture.foreignLine=true;await expect(readStoreBrainInsights("verified-admin",0)).rejects.toThrow("STORE_BRAIN_SOURCE_SCOPE:order_items");});
 it("preserves available operational evidence without inventing finance",async()=>{fixture.financeUnavailable=true;const r=await readStoreBrainInsights("verified-admin",0);expect(r.finance).toEqual({state:"unavailable",reason:"Verified merchandise finance unavailable"});expect(r.eventMoney.rows).toHaveLength(2);expect(JSON.stringify(r)).not.toContain("private finance error");});
 it("fails closed on incomplete order-item read rather than return zero sales",async()=>{
  fixture.brokenLineRead=true;await expect(readStoreBrainInsights("verified-admin",0,new Date("2026-11-27T02:00:00Z"))).rejects.toThrow("STORE_BRAIN_SOURCE_UNAVAILABLE:order_items");
 });
});
