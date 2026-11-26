import {createHash} from "node:crypto";
import {canonicalJson} from "@/lib/store/mutation-protocol.server";
import {parseCheckoutProofReply,type CheckoutHistoricalReceipt,type CheckoutRecoveryResult} from "@/lib/store/checkout-recovery-contract";
export type {CheckoutRecoveryResult} from "@/lib/store/checkout-recovery-contract";
type Obj=Record<string,unknown>;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX=/^[a-f0-9]{64}$/;
const id=(v:unknown):v is string=>typeof v==="string"&&UUID.test(v)&&v!=="00000000-0000-0000-0000-000000000000";
const object=(v:unknown):v is Obj=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const digest=(s:string)=>createHash("sha256").update(s).digest("hex");
export type CreationIdentity={creation_request_id:string;creation_secret?:string};
export type CreationBinding={p_request_id:string;p_actor:string|null;p_secret_hash:string|null;p_request_hash:string;p_quote_hash:string};
export type RecoveryBinding=Omit<CreationBinding,"p_request_hash">&{p_request_hash:null};
export function canonicalCreationRequest(request:Obj):string{
  const {creation_request_id,creation_secret,...body}=request;
  return canonicalJson(body);
}
export function bindCheckoutCreation(identity:CreationIdentity,actor:string|null,request:Obj):CreationBinding{
  if(!id(identity?.creation_request_id)||(actor!==null&&!id(actor))||
    (actor===null?(typeof identity.creation_secret!=="string"||!HEX.test(identity.creation_secret)):identity.creation_secret!==undefined)||
    (request.creation_request_id!==undefined&&request.creation_request_id!==identity.creation_request_id)||
    (request.creation_secret!==undefined&&request.creation_secret!==identity.creation_secret)||
    typeof request.expected_quote_hash!=="string"||!HEX.test(request.expected_quote_hash))
    throw Error("checkout_creation_identity_invalid");
  return {p_request_id:identity.creation_request_id,p_actor:actor,p_secret_hash:actor===null?digest(identity.creation_secret!):null,
    p_request_hash:digest(canonicalCreationRequest(request)),p_quote_hash:request.expected_quote_hash};
}
function assertScope(binding:CreationBinding|RecoveryBinding):void {
 if(!binding||!id(binding.p_request_id)||(binding.p_actor!==null&&!id(binding.p_actor))||
   (binding.p_actor===null?(typeof binding.p_secret_hash!=="string"||!HEX.test(binding.p_secret_hash)):binding.p_secret_hash!==null)||
   typeof binding.p_quote_hash!=="string"||!HEX.test(binding.p_quote_hash))throw Error("checkout_creation_identity_invalid");
}
export function assertExactCreationBinding(binding:CreationBinding):void {
 assertScope(binding);
 if(typeof binding.p_request_hash!=="string"||!HEX.test(binding.p_request_hash))throw Error("checkout_exact_request_required");
}
export function verifyCreationRequest(binding:CreationBinding,request:Obj):string {
 assertExactCreationBinding(binding);
 const canonical=canonicalCreationRequest(request);
 if(digest(canonical)!==binding.p_request_hash||request.expected_quote_hash!==binding.p_quote_hash||
    request.creation_request_id!==binding.p_request_id||
    (binding.p_actor===null?(typeof request.creation_secret!=="string"||digest(request.creation_secret)!==binding.p_secret_hash):request.creation_secret!==undefined))
   throw Error("checkout_creation_request_changed");
 return canonical;
}
export function bindCheckoutRecovery(identity:CreationIdentity,actor:string|null,quoteHash:string):RecoveryBinding {
 const b=bindCheckoutCreation(identity,actor,{expected_quote_hash:quoteHash});
 return {...b,p_request_hash:null};
}
export type CheckoutReceipt={order:Obj;created:boolean;evidence_hash:string;request_id:string};
export type CheckoutTerminalReceipt=CheckoutHistoricalReceipt&{state:"expired"|"linked";evidence_hash:string};
function historical(raw:unknown,binding:CreationBinding|RecoveryBinding):CheckoutHistoricalReceipt&{evidence_hash:string}{
 assertScope(binding);
 if(!object(raw)||typeof raw.evidence_hash!=="string"||!HEX.test(raw.evidence_hash))
   throw Error("checkout_creation_receipt_unavailable");
 const {evidence_hash,...fields}=raw;
 const parsed=parseCheckoutProofReply(fields,{requestId:binding.p_request_id,quoteHash:binding.p_quote_hash,guest:binding.p_actor===null});
 if(parsed.state==="absent"||parsed.state==="unavailable"||!("order_id" in parsed))throw Error("checkout_creation_receipt_unavailable");
 return {...parsed,evidence_hash};
}
export function assertCheckoutTerminalReceipt(raw:unknown,binding:CreationBinding):CheckoutTerminalReceipt|null {
 assertExactCreationBinding(binding);
 if(!object(raw)||!("state" in raw))return null;
 const parsed=historical(raw,binding);
 if(parsed.state!=="expired"&&parsed.state!=="linked")throw Error("checkout_creation_receipt_unavailable");
 return {...parsed,state:parsed.state};
}
export function parseCheckoutRecovery(raw:unknown,binding:RecoveryBinding):CheckoutRecoveryResult {
 assertScope(binding);
 if(binding.p_request_hash!==null)throw Error("checkout_proof_read_required");
 if(raw===null)return {state:"absent",request_id:binding.p_request_id};
 const {evidence_hash,...receipt}=historical(raw,binding);
 return receipt;
}
export function currentGuestCheckoutCapability(order:unknown,now=Date.now()):boolean {
 if(!object(order)||order.user_id!==null||!id(order.guest_token)||typeof order.guest_expires_at!=="string")return false;
 const expiry=Date.parse(order.guest_expires_at);
 return Number.isFinite(now)&&Number.isFinite(expiry)&&expiry>now;
}
export function assertCheckoutCreationReceipt(raw:unknown,binding:CreationBinding,kind:"lookup"|"create"):CheckoutReceipt{
 assertExactCreationBinding(binding);
 if(!object(raw)||Object.keys(raw).sort().join(",")!=="created,evidence_hash,order,request_id"||
    raw.request_id!==binding.p_request_id||typeof raw.created!=="boolean"||
    (kind==="lookup"&&raw.created)||typeof raw.evidence_hash!=="string"||!HEX.test(raw.evidence_hash)||!object(raw.order))
   throw Error("checkout_creation_receipt_unavailable");
 const order=raw.order,quote=order.commerce_quote;
 if(!id(order.id)||order.user_id!==binding.p_actor||
   (binding.p_actor===null?!currentGuestCheckoutCapability(order):order.guest_token!==null)||
   !object(quote)||quote.quote_hash!==binding.p_quote_hash||typeof order.total_cents!=="number"||
   !Number.isSafeInteger(order.total_cents)||order.total_cents<=0||order.total_cents!==quote.grand_total_cents||
   order.currency!==quote.currency||typeof order.currency!=="string"||!/^[A-Z]{3}$/.test(order.currency)||
   (order.payment_mode!=="sandbox"&&order.payment_mode!=="live"))
    throw Error("checkout_creation_receipt_unavailable");
 return {order,created:raw.created,evidence_hash:raw.evidence_hash,request_id:binding.p_request_id};
}
export type CheckoutCartSnapshot={id:string;items:{id:string;variant_id:string;quantity:number;customer_input_snapshot:unknown}[]};
export function verifyCheckoutCart(raw:CheckoutCartSnapshot|null,actor:string|null):CheckoutCartSnapshot|null{
 if(actor===null){if(raw!==null)throw Error("checkout_cart_scope_invalid");return null;}
 if(!raw||!id(raw.id)||!Array.isArray(raw.items)||!raw.items.length||raw.items.length>100)throw Error("checkout_cart_scope_invalid");
 const seen=new Set<string>();
 const items=raw.items.map(x=>{
  if(!id(x.id)||seen.has(x.id)||!id(x.variant_id)||!Number.isSafeInteger(x.quantity)||x.quantity<1||
      (x.customer_input_snapshot!==null&&!object(x.customer_input_snapshot)))throw Error("checkout_cart_evidence_invalid");
  seen.add(x.id);return {id:x.id,variant_id:x.variant_id,quantity:x.quantity,customer_input_snapshot:x.customer_input_snapshot};
 }).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 return {id:raw.id,items};
}
