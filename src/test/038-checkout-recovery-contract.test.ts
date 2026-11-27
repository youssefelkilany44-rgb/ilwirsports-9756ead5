import {parseGuestCheckoutCreation,parseGuestCheckoutReplay,parseGuestCheckoutPayment,parseMemberCheckoutCreation,parseMemberCheckoutReplay} from "@/lib/store/checkout-request-contract";
import {describe,it,expect} from "vitest";
import {parseCheckoutProofReply} from "@/lib/store/checkout-recovery-contract";
import {memberReentryRequest,guestReentryRequest,guestOriginalInput,freezeCheckoutRequest,matchesOriginalCheckoutRequest,type CheckoutReentryFields} from "@/lib/store/checkout-exact-reentry";
import {bindCheckoutCreation,bindCheckoutRecovery,parseCheckoutRecovery,assertCheckoutCreationReceipt,verifyCreationRequest} from "@/lib/store/checkout-creation-binding.server";
import {requireOriginalCheckoutCreationIdentity,ensureCheckoutCreationIdentity,readCheckoutCreationIdentity} from "@/lib/store/checkout-creation-identity";
const id="11111111-1111-4111-8111-111111111111",order="22222222-2222-4222-8222-222222222222",actor="33333333-3333-4333-8333-333333333333",q="a".repeat(64),secret="b".repeat(64);
const saved={creation_request_id:id,quote_hash:q,order_id:order};
const fields:CheckoutReentryFields={digital:false,email:"synthetic@example.test",name:"QA Person",phone:"0123456789",address:"Test address",city:"Test city",postcode:"00000",country:"Malaysia",notes:"",reward:"",gift:""};
const proof={state:"ready",request_id:id,order_id:order,quote_hash:q,total_cents:1000,currency:"MYR",payment_mode:"sandbox",receipt_at:"2026-01-01T00:00:00Z"};
describe("T067 checkout recovery separation",()=>{
 it("proof-only rejects status, credentials and authority at both boundaries",()=>{
  const scope={requestId:id,quoteHash:q,guest:true,knownOrderId:order},b=bindCheckoutRecovery({...saved,creation_secret:secret},null,q);
  expect(parseCheckoutProofReply(proof,scope)).toEqual(proof);
  expect(parseCheckoutRecovery({...proof,evidence_hash:q},b)).toEqual(proof);
  for(const key of ["order_status","payment_status","status","guest_token","retire_allowed","payment_authorized"]){
   expect(()=>parseCheckoutProofReply({...proof,[key]:true},scope)).toThrow();
   expect(()=>parseCheckoutRecovery({...proof,evidence_hash:q,[key]:true},b)).toThrow();
  }
  expect(()=>parseCheckoutProofReply({state:"absent",request_id:id},scope)).toThrow();
  expect(()=>assertCheckoutCreationReceipt(proof,b as never,"lookup")).toThrow();
 });
 it("re-entry reproduces original request without cart or contact persistence",()=>{
  const m=memberReentryRequest(saved,fields);
  expect(m).toEqual({creation_request_id:id,expected_quote_hash:q,shipping_name:fields.name,shipping_phone:fields.phone,shipping_address:fields.address,shipping_city:fields.city,shipping_postcode:fields.postcode,shipping_country:fields.country,notes:"",reward_code:null,selected_gift_variant_id:null});
  const b=bindCheckoutCreation(m,actor,m);expect(verifyCreationRequest(b,m)).not.toContain(secret);
  expect(()=>verifyCreationRequest(b,memberReentryRequest(saved,{...fields,phone:"9999999"}))).toThrow();
  const items=[{variant_id:order,quantity:1}],g=guestReentryRequest({...saved,creation_secret:secret},{...fields,digital:true},items);
  expect(g.shipping_postcode).toBe("00000");expect(g.notes).toBeNull();
  expect(()=>guestReentryRequest({...saved,creation_secret:secret},fields,[])).toThrow();
  const gb=bindCheckoutCreation(g,null,g);expect(()=>verifyCreationRequest(gb,{...g,items:[{...items[0],quantity:2}]})).toThrow();
 });
 it("shares initial guest construction, notes, personalized lines and reward/gift with re-entry",()=>{
  const originalItems=[{variant_id:order,quantity:2,customization:{config_revision:id,values:{name:"QA"}}}];
  const f={...fields,notes:"Original note",reward:"QA-REWARD",gift:actor,digital:true};
  const guestSaved={...saved,creation_secret:secret};
  const initial=freezeCheckoutRequest({...guestOriginalInput(q,f,originalItems),creation_request_id:id,creation_secret:secret});
  const rebuilt=guestReentryRequest(guestSaved,f,originalItems);
  expect(verifyCreationRequest(bindCheckoutCreation(initial,null,initial),rebuilt)).toContain("Original note");
  expect(matchesOriginalCheckoutRequest(guestSaved,initial)).toBe(true);
  expect(matchesOriginalCheckoutRequest({...guestSaved,quote_hash:secret},initial)).toBe(false);
  expect(Object.isFrozen(initial.items[0].customization)).toBe(true);
 });
 it("legacy creation and payment payloads fail closed with update guidance",()=>{
  for(const call of [
   ()=>parseMemberCheckoutCreation({expected_quote_hash:q,shipping_name:"Legacy"}),
   ()=>parseGuestCheckoutCreation({expected_quote_hash:q,email:"legacy@example.test"}),
   ()=>parseMemberCheckoutReplay({order_id:order}),
   ()=>parseGuestCheckoutReplay({order_id:order}),
   ()=>parseGuestCheckoutPayment({order_id:order,guest_token:actor}),
  ])expect(call).toThrow(/CHECKOUT_CLIENT_UPDATE_REQUIRED/);
 });
 it("initial and replay validators normalize exactly the same original body",()=>{
  const f={...fields,email:" QA@Example.Test ",name:" QA Person ",notes:"original",reward:" QA-REWARD ",gift:actor};
  const items=[{variant_id:order,quantity:2,customization:{config_revision:id,values:{name:"QA"}}}];
  const guestSaved={...saved,creation_secret:secret};
  const raw={...guestOriginalInput(q,f,items),creation_request_id:id,creation_secret:secret};
  const initial=parseGuestCheckoutCreation(raw);
  const replay=parseGuestCheckoutReplay({order_id:order,checkout_request:guestReentryRequest(guestSaved,f,items)}).checkout_request;
  expect(replay).toEqual(initial);
  expect(verifyCreationRequest(bindCheckoutCreation(initial,null,initial),replay)).toContain("original");
  expect(parseGuestCheckoutPayment({order_id:order,guest_token:actor,checkout_request:raw}).checkout_request).toEqual(initial);
  expect(()=>parseGuestCheckoutPayment({order_id:order,guest_token:actor,checkout_request:proof})).toThrow();
  const member=parseMemberCheckoutCreation(memberReentryRequest(saved,f));
  expect(parseMemberCheckoutReplay({order_id:order,checkout_request:member}).checkout_request).toEqual(member);
 });
 it("refuses re-entry when original attempt disappears",()=>{
  const map=new Map<string,string>(),storage={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v)},removeItem:(k:string)=>{map.delete(k)}};
  ensureCheckoutCreationIdentity(storage,actor,false,q,()=>id);
  const original=readCheckoutCreationIdentity(storage,actor,false)!;map.clear();
  expect(()=>requireOriginalCheckoutCreationIdentity(storage,actor,false,original,q)).toThrow();
 });
});
