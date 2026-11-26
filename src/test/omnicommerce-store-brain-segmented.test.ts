import {describe,it,expect} from "vitest";
import {summarizeEventMoney,summarizeProductLineValues} from "@/lib/store-brain-segmented";
const pay=(currency:unknown,amount_cents:unknown,mode="live")=>({event:"payment_success",currency,amount_cents,mode});
describe("Store Brain segmented evidence",()=>{
 it("separates nominal amounts, compares only matching currencies and excludes sandbox",()=>{
  const s=summarizeEventMoney([pay("MYR",1000),pay("USD",200),pay("MYR",100000,"sandbox"),{event:"checkout_start",mode:"live"}],[pay("MYR",500),pay("USD",400),pay("SGD",100)]);
  expect(s.checkoutStarts).toBe(1);expect(s.paidOrders).toBe(2);
  expect(s.rows.map(x=>[x.currency,x.valueCents,x.previousValueCents,x.deltaPct])).toEqual([["MYR",1000,500,1],["SGD",0,100,-1],["USD",200,400,-0.5]]);
 });
 it("does not invent a currency or value for malformed evidence",()=>{
  const s=summarizeEventMoney([pay("MYR",1000),pay(null,5),pay("USD",null),pay("MYR",999,"unknown")],[pay("MYR",500)]);
  expect(s.paidOrders).toBe(3);expect(s.unknownCurrencyEvents).toBe(1);expect(s.invalidValueEvents).toBe(1);expect(s.excludedUnknownMode).toBe(1);
  expect(s.rows.every(x=>x.valueCents===null&&x.deltaPct===null)).toBe(true);
 });
 it("returns no synthetic MYR bucket on an empty source",()=>expect(summarizeEventMoney([],[]).rows).toEqual([]));
 it("keeps free claims separate and excludes sandbox and unknown modes",()=>{
  const order=(payment_mode:string|null,currency:string,unit_price_cents:number,quantity=1)=>({payment_mode,currency,order_items:[{product_id:"p",product_title:"Kit",unit_price_cents,quantity}]});
  const s=summarizeProductLineValues([order("live","MYR",1000,2),order("live","USD",300),order("free","MYR",9000,3),order("sandbox","MYR",100000),order(null,"MYR",777)]);
  expect(s.rows.map(x=>[x.kind,x.currency,x.units,x.revenueCents])).toEqual([["free",null,3,0],["paid","MYR",2,2000],["paid","USD",1,300]]);
  expect(s.unknownModeOrders).toBe(1);expect(s.productIds).toEqual(["p"]);
 });
 it("does not default invalid order currency or item price to zero",()=>{
  const s=summarizeProductLineValues([{payment_mode:"live",currency:"bad",order_items:[{product_id:"p",quantity:1,unit_price_cents:10}]},{payment_mode:"live",currency:"USD",order_items:[{product_id:"p",quantity:1,unit_price_cents:null}]}]);
  expect(s.rows.every(x=>x.revenueCents===null)).toBe(true);expect(s.unknownCurrencyOrders).toBe(1);expect(s.invalidLineCount).toBe(1);
 });
 it("preserves row-level incompleteness and unresolved product associations",()=>{
  const s=summarizeProductLineValues([{payment_mode:"live",currency:"MYR",order_items:[{product_id:"p",quantity:null,unit_price_cents:100},{product_id:"p",quantity:1,unit_price_cents:100},{product_id:null,quantity:1,unit_price_cents:100}]}]);
  expect(s.rows[0]).toMatchObject({units:1,revenueCents:null,invalidLines:1});
  expect(s.unresolvedProductLines).toBe(1);
 });
});
