import {describe,it,expect,vi,beforeEach} from "vitest";
const {db,loadFeedItems,readStoreBrainFinance,reads,fixture}=vi.hoisted(()=>{
 const reads:Array<{table:string;columns:string;from:number;to:number}>=[];const fixture={brokenLineRead:false};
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
  const data=()=>table==="store_events"&&prior?[{id:"e0",event:"payment_success",mode:"live",amount_cents:500,currency:"MYR"}]:rows[table]??[];
  const builder:any={select(s:string){columns=s;return builder;},in(){return builder;},eq(k:string,v:string){if(k==="event"&&v==="payment_success")prior=true;return builder;},is(){return builder;},gte(){return builder;},lt(){return builder;},or(){return builder;},order(){return builder;},limit(){return builder;},
   range(from:number,to:number){reads.push({table,columns,from,to});return Promise.resolve(fixture.brokenLineRead&&table==="order_items"?{data:null,error:{message:"failed"},count:null}:{data:data().slice(from,from+1),error:null,count:data().length});},
   then(resolve:(x:unknown)=>unknown){return Promise.resolve({data:data(),error:null,count:data().length}).then(resolve);}};
  return builder;
 }};
 return {db,reads,fixture,loadFeedItems:vi.fn(async()=>({error:null,items:[],skipped:[]})),readStoreBrainFinance:vi.fn(async()=>({state:"reconciled",window:{start:"2026-11-23T00:00:00Z",end:"2026-11-24T00:00:00Z",previousStart:"2026-11-16T00:00:00Z",previousEnd:"2026-11-17T00:00:00Z"},rows:[],basis:"order_creation_cohort_as_of_read"}))};
});
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:db}));
vi.mock("@/lib/store-feed.server",()=>({loadFeedItems}));
vi.mock("@/lib/store-brain-finance.server",()=>({readStoreBrainFinance}));
import {readStoreBrainInsights} from "@/lib/store-brain-insights.server";
describe("shared Store Brain reader",()=>{
 beforeEach(()=>{reads.length=0;fixture.brokenLineRead=false;});
 it("reads complete paginated first-party sources, real order-item variant projection and separate currencies",async()=>{
  const r=await readStoreBrainInsights(0);
  expect(r.kpi.revenueCents).toBeNull();expect(r.kpi.paidOrders).toBe(2);expect(r.kpi.addToCart).toBe(0);
  expect(r.eventMoney.rows.map(x=>[x.currency,x.valueCents])).toEqual([["MYR",1000],["USD",300]]);
  expect(r.topProducts.map(x=>[x.kind,x.currency,x.units,x.revenueCents])).toEqual([["free",null,3,0],["paid","MYR",2,1000],["paid","USD",1,300]]);
  expect(reads.filter(x=>x.table==="order_items").map(x=>x.from)).toEqual([0,1,2]);
  expect(reads.find(x=>x.table==="order_items")?.columns).toContain("product_variants!order_items_variant_id_fkey(product_id)");
  expect(r.lowPerformers).toEqual([]);
 });
 it("fails closed on incomplete order-item read rather than return zero sales",async()=>{
  fixture.brokenLineRead=true;await expect(readStoreBrainInsights(0)).rejects.toThrow("STORE_BRAIN_SOURCE_UNAVAILABLE:order_items");
 });
});
