import {isReceiptIdentifier} from "@/lib/store/digital-journey-evidence";
type Obj=Record<string,unknown>;
const object=(v:unknown):v is Obj=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const HEX=/^[a-f0-9]{64}$/;
export type CheckoutRecoveryScope={requestId:string;quoteHash:string;guest:boolean;knownOrderId?:string};
export type CheckoutHistoricalReceipt={
 state:"ready"|"expired"|"linked";request_id:string;order_id:string;quote_hash:string;
 total_cents:number;currency:string;payment_mode:"sandbox"|"live";receipt_at:string;
};
export type CheckoutRecoveryResult=
 | {state:"absent"|"unavailable";request_id:string}
 | CheckoutHistoricalReceipt;
const receiptKeys="currency,order_id,payment_mode,quote_hash,receipt_at,request_id,state,total_cents";
/** This is evidence of creation only, NEVER a current order or payment state. */
export function parseCheckoutProofReply(value:unknown,scope:CheckoutRecoveryScope):CheckoutRecoveryResult {
 const refuse=()=>{throw Error("checkout_creation_receipt_unavailable");};
 if(!object(value)||!isReceiptIdentifier(scope.requestId)||typeof scope.quoteHash!=="string"||!HEX.test(scope.quoteHash)||
   value.request_id!==scope.requestId)return refuse();
 const keys=Object.keys(value).sort().join(",");
 if(value.state==="absent"||value.state==="unavailable"){
   if(keys!=="request_id,state"||(value.state==="absent"&&scope.knownOrderId!==undefined))return refuse();
   return {state:value.state,request_id:scope.requestId};
 }
 if(keys!==receiptKeys||!(value.state==="ready"||value.state==="expired"||value.state==="linked")||
   (!scope.guest&&value.state!=="ready")||!isReceiptIdentifier(value.order_id)||
   (scope.knownOrderId!==undefined&&value.order_id!==scope.knownOrderId)||value.quote_hash!==scope.quoteHash||
   typeof value.total_cents!=="number"||!Number.isSafeInteger(value.total_cents)||value.total_cents<=0||
   typeof value.currency!=="string"||!/^[A-Z]{3}$/.test(value.currency)||
   (value.payment_mode!=="sandbox"&&value.payment_mode!=="live")||
   typeof value.receipt_at!=="string"||!Number.isFinite(Date.parse(value.receipt_at)))return refuse();
 return {state:value.state,request_id:scope.requestId,order_id:value.order_id,quote_hash:scope.quoteHash,
   total_cents:value.total_cents,currency:value.currency,payment_mode:value.payment_mode,receipt_at:value.receipt_at};
}
/** UI may reopen the original input form, not a payment rail or a new identity. */
export function mayReenterOriginalCheckout(reply:CheckoutRecoveryResult|null,requestId:string):boolean {
 return !!reply&&reply.request_id===requestId&&(reply.state==="ready"||reply.state==="absent");
}
