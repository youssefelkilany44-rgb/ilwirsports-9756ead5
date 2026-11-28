import {describe,it,expect} from "vitest";
import {isClosedIsolatedTestOrder} from "@/lib/store/checkout-closed-test";
import {parseCheckoutJourneyReply,type CheckoutHistoricalReceipt} from "@/lib/store/checkout-recovery-contract";
import {ensureCheckoutCreationIdentity,rememberCheckoutCreation,readCheckoutCreationIdentity,retireCheckoutJourney,parkCheckoutForDifferentQuote} from "@/lib/store/checkout-creation-identity";
const requestId="11111111-1111-4111-8111-111111111111",orderId="22222222-2222-4222-8222-222222222222",actor="33333333-3333-4333-8333-333333333333",next="44444444-4444-4444-8444-444444444444",quoteHash="a".repeat(64);
const receipt:CheckoutHistoricalReceipt={state:"ready",request_id:requestId,order_id:orderId,quote_hash:quoteHash,total_cents:3325,currency:"MYR",payment_mode:"sandbox",receipt_at:"2026-11-28T07:40:04Z"};
const order={id:orderId,user_id:actor,status:"abandoned",payment_mode:"sandbox",reservation_released:true,total_cents:3325,currency:"MYR"};
const scope={requestId,quoteHash,guest:false,knownOrderId:orderId};
describe("R108 isolated closed checkout",()=>{
 it.each(["abandoned","cancelled","failed"])("releases only the browser hold for a closed %s isolated test order",status=>{
  expect(isClosedIsolatedTestOrder(receipt,actor,{...order,status},true,["sandbox"])).toBe(true);
 });
 it.each(["pending","pending_review","paid","refunded"])("never classifies %s as a closed test",status=>{
  expect(isClosedIsolatedTestOrder(receipt,actor,{...order,status},true,["sandbox"])).toBe(false);
 });
 it("does not retire real payments, another actor, missing evidence, or a still-reserved order",()=>{
  expect(isClosedIsolatedTestOrder({...receipt,payment_mode:"live"},actor,order,true,["sandbox"])).toBe(false);
  expect(isClosedIsolatedTestOrder(receipt,actor,{...order,payment_mode:"live"},true,["sandbox"])).toBe(false);
  expect(isClosedIsolatedTestOrder(receipt,actor,order,false,["sandbox"])).toBe(false);
  expect(isClosedIsolatedTestOrder(receipt,actor,order,true,["live"])).toBe(false);
  expect(isClosedIsolatedTestOrder(receipt,actor,order,true,null)).toBe(false);
  expect(isClosedIsolatedTestOrder(receipt,actor,{...order,reservation_released:false},true,["sandbox"])).toBe(false);
  expect(isClosedIsolatedTestOrder(receipt,actor,{...order,user_id:next},true,["sandbox"])).toBe(false);
  expect(isClosedIsolatedTestOrder(receipt,actor,{...order,total_cents:1},true,["sandbox"])).toBe(false);
 });
 it("also respects an independently bound guest receipt",()=>{
  expect(isClosedIsolatedTestOrder(receipt,null,{...order,user_id:null},true,["sandbox"])).toBe(true);
  expect(isClosedIsolatedTestOrder(receipt,null,order,true,["sandbox"])).toBe(false);
 });
 it("requires a Sandbox receipt and removes only the exact old marker, so the next explicit checkout has a fresh identity",()=>{
  const reply=parseCheckoutJourneyReply({receipt,disposition:"closed_test",original_request:null},scope);
  expect(()=>parseCheckoutJourneyReply({receipt:{...receipt,payment_mode:"live"},disposition:"closed_test",original_request:null},scope)).toThrow();
  const map=new Map<string,string>(),storage={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v)},removeItem:(k:string)=>{map.delete(k)}};
  ensureCheckoutCreationIdentity(storage,actor,false,quoteHash,()=>requestId);
  rememberCheckoutCreation(storage,actor,false,{creation_request_id:requestId},orderId);
  const old=readCheckoutCreationIdentity(storage,actor,false)!;
  expect(retireCheckoutJourney(storage,actor,false,old,reply)).toBe(true);
  expect(ensureCheckoutCreationIdentity(storage,actor,false,"b".repeat(64),()=>next).creation_request_id).toBe(next);
  expect(retireCheckoutJourney(storage,actor,false,old,reply)).toBe(false);
 });
});

describe("R114 separate purchase identities",()=>{
 it.each([false,true])("preserves and restores the exact earlier quote, guest=%s",guest=>{
  const map=new Map<string,string>(),storage={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v)},removeItem:(k:string)=>{map.delete(k)}};
  const owner=guest?null:actor,nextQuote="b".repeat(64);
  const original=ensureCheckoutCreationIdentity(storage,owner,guest,quoteHash,()=>requestId,()=>"d".repeat(64));
  rememberCheckoutCreation(storage,owner,guest,original,orderId);
  const old=readCheckoutCreationIdentity(storage,owner,guest)!;
  expect(parkCheckoutForDifferentQuote(storage,owner,guest,old,receipt,quoteHash)).toBe(false);
  expect(parkCheckoutForDifferentQuote(storage,owner,guest,old,{...receipt,order_id:next},nextQuote)).toBe(false);
  expect(parkCheckoutForDifferentQuote(storage,owner,guest,old,receipt,nextQuote)).toBe(true);
  expect(ensureCheckoutCreationIdentity(storage,owner,guest,nextQuote,()=>next,()=>"e".repeat(64)).creation_request_id).toBe(next);
  expect(parkCheckoutForDifferentQuote(storage,owner,guest,old,receipt,nextQuote)).toBe(false);
  // A second purchase finishes; choosing the original quote must reuse its prior identity.
  rememberCheckoutCreation(storage,owner,guest,{creation_request_id:next,...(guest?{creation_secret:"e".repeat(64)}:{})},next);
  const active=readCheckoutCreationIdentity(storage,owner,guest)!;
  expect(retireCheckoutJourney(storage,owner,guest,active,{receipt:{...receipt,request_id:next,order_id:next,quote_hash:nextQuote},disposition:"settled",original_request:null})).toBe(true);
  expect(ensureCheckoutCreationIdentity(storage,owner,guest,quoteHash,()=>next)).toEqual(original);
  expect(readCheckoutCreationIdentity(storage,owner,guest)).toEqual(old);
  expect(retireCheckoutJourney(storage,owner,guest,old,{receipt,disposition:"settled",original_request:null})).toBe(true);
  expect(ensureCheckoutCreationIdentity(storage,owner,guest,quoteHash,()=>next,()=>"f".repeat(64)).creation_request_id).toBe(next);
 });
});
