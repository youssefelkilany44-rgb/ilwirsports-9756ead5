import {supabaseAdmin} from "@/integrations/supabase/client.server";
import {parseMajorUnitsToCents} from "@/lib/provider-amount-check";
import {knownHitPayMethod} from "./payment-instrument";
type Evidence={orderId:string;reference:string;mode:"sandbox"|"live";charge:string;method:string;amount:number;currency:string};
type Delivery={headerVerified:boolean;headerObject:string;saltName:string|null;orderId:string|null;reference:string|null;payload:Record<string,string>};
const safeId=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
export function parseVerifiedHitPayInstrument(input:Delivery):Evidence|null{
 const {payload,orderId,reference,saltName}=input;
 if(!input.headerVerified||input.headerObject!=="payment_request"||payload.status!=="completed"||!orderId||!safeId(reference)||payload.reference_number!==orderId||payload.id!==reference)return null;
 const match=saltName?.match(/^HITPAY_(SANDBOX|LIVE)_(?:WEBHOOK_|STANDBY_)?SALT(?:#\d+)?$/);
 if(!match)return null;
 const amount=parseMajorUnitsToCents(payload.amount),currency=payload.currency?.toUpperCase();
 if(amount===null||amount<=0||amount>2147483647||!currency||! /^[A-Z]{3}$/.test(currency))return null;
 let payments:unknown;
 try{payments=JSON.parse(payload.payments??"null")}catch{return null}
 if(!Array.isArray(payments)||payments.length===0||payments.length>100)return null;
 const successes=payments.filter(p=>p&&typeof p==="object"&&p.status==="succeeded");
 if(successes.length!==1)return null;
 const captured=successes[0];
 if(!safeId(captured.id)||parseMajorUnitsToCents(typeof captured.amount==="number"?String(captured.amount):captured.amount)!==amount||typeof captured.currency!=="string"||captured.currency.toUpperCase()!==currency)return null;
 const outer=payload.payment_type||null,inner=captured.payment_type??null;
 if(outer!==null&&inner!==null&&outer!==inner)return null;
 const method=inner??outer;
 if(!knownHitPayMethod(method))return null;
 return {orderId,reference,mode:match[1]==="LIVE"?"live":"sandbox",charge:captured.id,method,amount,currency};
}
export async function captureVerifiedHitPayInstrument(input:Delivery):Promise<void>{
 const e=parseVerifiedHitPayInstrument(input);
 if(!e)return;
 try{
  const result=await (supabaseAdmin as any).rpc("record_store_payment_instrument_v1",{p_order:e.orderId,p_ref:e.reference,p_mode:e.mode,p_charge:e.charge,p_method:e.method,p_amount:e.amount,p_currency:e.currency});
  if(result.error)console.warn("[payment-instrument] evidence write unavailable");
 }catch{console.warn("[payment-instrument] evidence write unavailable");}
}
type Payment={id:string;provider:string;provider_ref?:string|null;amount_cents:number;currency:string;status:string};
export function selectVerifiedInstrument(payment:Payment,mode:unknown,rows:unknown):string|null{
 if(payment.provider!=="hitpay"||!["succeeded","refunded"].includes(payment.status)||!["sandbox","live"].includes(String(mode))||!Array.isArray(rows))return null;
 const matching=rows.filter(r=>r?.payment_id===payment.id);
 if(matching.length!==1)return null;
 const r=matching[0];
 return r.payment_mode===mode&&r.provider_reference===payment.provider_ref&&r.amount_cents===payment.amount_cents&&r.currency===payment.currency?.toUpperCase()&&knownHitPayMethod(r.method_code)?r.method_code:null;
}
export async function readPaymentInstrumentRows(orderId:string):Promise<unknown[]>{
 try{
  const r=await (supabaseAdmin as any).from("store_payment_instrument_evidence_v1").select("payment_id,payment_mode,provider_reference,method_code,amount_cents,currency").eq("order_id",orderId).limit(101);
  return !r.error&&Array.isArray(r.data)&&r.data.length<=100?r.data:[];
 }catch{return [];}
}
