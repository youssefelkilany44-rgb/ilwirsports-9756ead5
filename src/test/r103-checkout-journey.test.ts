import {describe,it,expect} from "vitest";
import * as contract from "@/lib/store/checkout-recovery-contract";
import * as identity from "@/lib/store/checkout-creation-identity";

const requestId="11111111-1111-4111-8111-111111111111";
const orderId="22222222-2222-4222-8222-222222222222";
const actor="33333333-3333-4333-8333-333333333333";
const quoteHash="a".repeat(64);
const scope={requestId,quoteHash,guest:false,knownOrderId:orderId};
const receipt={state:"ready",request_id:requestId,order_id:orderId,quote_hash:quoteHash,total_cents:3325,currency:"MYR",payment_mode:"sandbox",receipt_at:"2026-11-28T06:06:39Z"};
const original={creation_request_id:requestId,expected_quote_hash:quoteHash,shipping_name:"Test Buyer",shipping_phone:"0123456789",notes:"",reward_code:null,selected_gift_variant_id:null};
const parse=(raw:unknown,s=scope)=>(contract as any).parseCheckoutJourneyReply(raw,s);
describe("R103 automatic checkout recovery",()=>{
 it("keeps historical proof distinct from a verified closed-unpaid disposition",()=>{
   expect(parse({receipt,disposition:"closed_unpaid",original_request:null})).toMatchObject({receipt,disposition:"closed_unpaid"});
   expect(()=>parse({receipt:{...receipt,order_id:actor},disposition:"closed_unpaid",original_request:null})).toThrow();
   expect(()=>parse({receipt:{state:"absent",request_id:requestId},disposition:"closed_unpaid",original_request:null})).toThrow();
 });
 it("restores only the exactly bound original request, never authorizes payment from a proof",()=>{
   expect(parse({receipt,disposition:"resume",original_request:original})).toMatchObject({original_request:original});
   expect(()=>parse({receipt,disposition:"resume",original_request:{...original,expected_quote_hash:"b".repeat(64)}})).toThrow();
   expect(()=>parse({receipt,disposition:"resume",original_request:{...original,guest_token:actor}})).toThrow();
   expect(()=>parse({receipt,disposition:"closed_unpaid",original_request:original})).toThrow();
 });
 it("retires only the exact persisted attempt, not a replacement in another tab",()=>{
   const data=new Map<string,string>(),storage={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v)},removeItem:(k:string)=>{data.delete(k)}};
   identity.ensureCheckoutCreationIdentity(storage,actor,false,quoteHash,()=>requestId);
   identity.rememberCheckoutCreation(storage,actor,false,{creation_request_id:requestId},orderId);
   const expected=identity.readCheckoutCreationIdentity(storage,actor,false)!;
   expect((identity as any).retireCheckoutJourney(storage,actor,false,expected,{receipt,disposition:"closed_unpaid",original_request:null})).toBe(true);
   identity.ensureCheckoutCreationIdentity(storage,actor,false,quoteHash,()=>actor);
   expect((identity as any).retireCheckoutJourney(storage,actor,false,expected,{receipt,disposition:"closed_unpaid",original_request:null})).toBe(false);
   expect(identity.readCheckoutCreationIdentity(storage,actor,false)?.creation_request_id).toBe(actor);
 });
});
