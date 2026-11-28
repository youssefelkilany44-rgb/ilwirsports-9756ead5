import { isReceiptIdentifier } from "@/lib/store/digital-journey-evidence";
import type { CustomerActorSnapshot } from "@/lib/store/customer-read-scope";
type Transport = { signal?: AbortSignal; fetch: typeof globalThis.fetch };
/** Guest pricing deliberately carries no account credentials, even when a
 * signed-in shopper explicitly opens guest checkout. It must not cross epochs. */
export async function readGuestQuote<T>(args: {
  actor: string | null; revision: number; signal?: AbortSignal;
  current: () => CustomerActorSnapshot;
  read: (transport: Transport) => Promise<T>;
}): Promise<T> {
  const assertCurrent = () => {
    const s = args.current();
    if (args.signal?.aborted || !s.authConfirmed || s.actorRevision !== args.revision ||
        (s.user?.id ?? null) !== args.actor || (args.actor
          ? s.session?.user.id !== args.actor || !s.session.access_token : s.session !== null))
      throw new Error("quote_scope_changed");
  };
  assertCurrent();
  const fetch: typeof globalThis.fetch = async (request,init) => {
    assertCurrent();
    const headers = new Headers(init?.headers ?? (request instanceof Request ? request.headers : undefined));
    headers.delete("authorization");
    const outbound = new Request(request,{...init,headers,signal:args.signal,credentials:"omit",redirect:"error"});
    assertCurrent();
    const response = await globalThis.fetch(outbound);
    try {assertCurrent();} catch(e) {void response.body?.cancel().catch(()=>undefined);throw e;}
    return response;
  };
  try {const data=await args.read({signal:args.signal,fetch});assertCurrent();return data;}
  catch(e){assertCurrent();throw e;}
}
export function requireQuoteEvidence<T>(value:T):T {
  const q=value as {quote_hash?:unknown;grand_total_cents?:unknown;currency?:unknown;lines?:unknown}|null;
  if (!q || typeof q.quote_hash!=="string" || !/^[0-9a-f]{64}$/i.test(q.quote_hash) ||
      typeof q.grand_total_cents!=="number" || !Number.isSafeInteger(q.grand_total_cents) ||
      q.grand_total_cents<0 || typeof q.currency!=="string" || !/^[A-Z]{3}$/.test(q.currency) ||
      !Array.isArray(q.lines) || !q.lines.length) throw new Error("QUOTE_UNAVAILABLE");
  return value;
}
export function verifyReceiptUpload(value: unknown, actor:string, order:string, storageBase:string|undefined) {
  if (!value || typeof value!=="object" || !isReceiptIdentifier(actor)||!isReceiptIdentifier(order)||!storageBase) return null;
  const r=value as Record<string,unknown>;
  if(typeof r.path!=="string"||typeof r.signedUrl!=="string"||typeof r.token!=="string"||!r.token) return null;
  const prefix=actor+"/"+order+"-";
  if(!r.path.startsWith(prefix)||!/^\d+\.(png|jpe?g|heic|heif)$/.test(r.path.slice(prefix.length)))return null;
  try{
    const expected=new URL(storageBase),u=new URL(r.signedUrl);
    if(expected.protocol!=="https:"||expected.username||expected.password||u.protocol!=="https:"||
      u.origin!==expected.origin||u.username||u.password||u.hash||
      u.pathname!=="/storage/v1/object/upload/sign/manual-payments/"+r.path||
      u.searchParams.get("token")!==r.token||Array.from(u.searchParams.keys()).length!==1)return null;
    return {url:u.href,path:r.path};
  }catch{return null;}
}
export function hasVerifiedManualPayment(value:unknown):value is {ok:true;payment_id:string;whatsapp_number?:string|null} {
  const r=value as {ok?:unknown;payment_id?:unknown;whatsapp_number?:unknown}|null;
  return !!r&&r.ok===true&&isReceiptIdentifier(r.payment_id)&&
    (r.whatsapp_number==null||typeof r.whatsapp_number==="string");
}
/** Membership server owns provider mode and lease. A response missing evidence
 * is never a browser redirect. No environment inference from a URL alone. */
export function membershipCheckoutUrl(value:unknown, expected:{actor:string|null;tier:string;cycle:string}):string|null {
  const r=value as {intent_id?:unknown;url?:unknown;provider_ref?:unknown;recurring_billing_id?:unknown;actor_id?:unknown;tier?:unknown;cycle?:unknown;mode?:unknown}|null;
  if(!r||!isReceiptIdentifier(r.intent_id)||!isReceiptIdentifier(expected.actor)||r.actor_id!==expected.actor||r.tier!==expected.tier||r.cycle!==expected.cycle||(r.mode!=="sandbox"&&r.mode!=="live")||typeof r.url!=="string"||
     typeof r.provider_ref!=="string"||!r.provider_ref.trim()||r.provider_ref!==r.recurring_billing_id)return null;
  try{
    const u=new URL(r.url);
    if(u.protocol!=="https:"||u.username||u.password||u.port||
      !(u.hostname==="hit-pay.com"||u.hostname.endsWith(".hit-pay.com")||(r.mode==="sandbox"&&u.hostname==="hitpay-billing-sandbox.fly.dev")))return null;
    return u.href;
  }catch{return null;}
}

type ProofStorage=Pick<Storage,"getItem"|"setItem"|"removeItem">;
function proofKey(actor:string,order:string){if(!isReceiptIdentifier(actor)||!isReceiptIdentifier(order))throw Error("manual_proof_scope_changed");return "ilwir:manual-proof:v1:"+actor+":"+order;}
function validProofPath(path:unknown,actor:string,order:string):path is string{const prefix=actor+"/"+order+"-";return typeof path==="string"&&path.startsWith(prefix)&&/^\d{1,20}\.(png|jpe?g|heic|heif)$/.test(path.slice(prefix.length));}
export function readPendingManualProof(storage:ProofStorage,actor:string,order:string):string|null{
 const raw=storage.getItem(proofKey(actor,order));if(raw===null)return null;
 if(!validProofPath(raw,actor,order))throw Error("manual_proof_scope_changed");return raw;
}
export function rememberPendingManualProof(storage:ProofStorage,actor:string,order:string,path:string){
 if(!validProofPath(path,actor,order))throw Error("manual_proof_scope_changed");
 const previous=readPendingManualProof(storage,actor,order);if(previous!==null&&previous!==path)throw Error("manual_proof_unresolved");
 storage.setItem(proofKey(actor,order),path);if(readPendingManualProof(storage,actor,order)!==path)throw Error("manual_proof_unresolved");
}
export function clearPendingManualProof(storage:ProofStorage,actor:string,order:string,path:string){
 if(readPendingManualProof(storage,actor,order)!==path)throw Error("manual_proof_unresolved");storage.removeItem(proofKey(actor,order));
 if(readPendingManualProof(storage,actor,order)!==null)throw Error("manual_proof_unresolved");
}
const receiptRejectionMessages={
 not_completed_transfer:"This image does not show a completed bank transfer. Upload the payment receipt from your bank or e-wallet.",
 missing_receipt_fields:"We could not read the amount, recipient, bank and transaction reference. Upload a clearer receipt.",
 receipt_amount_mismatch:"The amount or currency does not match this order. Check the transfer and upload the correct receipt.",
 receipt_recipient_mismatch:"The recipient does not match the configured payment account. Check your transfer details and contact support if needed.",
 receipt_needs_review:"This image could not be reliably verified as a receipt. Upload a clearer original screenshot, or contact support.",
 receipt_scan_unavailable:"Receipt checking is temporarily unavailable. No payment was submitted. Try again shortly.",
} as const;
export function readReceiptRejection(value:unknown,expected:{actor:string;order:string;path:string}):string|null{
 const r=value as Record<string,unknown>|null;
 if(!r||r.ok!==false||r.created!==false||r.actor_id!==expected.actor||r.order_id!==expected.order||r.receipt_path!==expected.path||
 !validProofPath(r.receipt_path,expected.actor,expected.order)||typeof r.receipt_rejection!=="string"||!Object.prototype.hasOwnProperty.call(receiptRejectionMessages,r.receipt_rejection))return null;
 return receiptRejectionMessages[r.receipt_rejection as keyof typeof receiptRejectionMessages];
}
export function verifyManualProofReceipt(value:unknown,expected:{actor:string;order:string;path:string;reconcile:boolean}){
 const r=value as Record<string,unknown>|null;
 if(!r||r.ok!==true||!isReceiptIdentifier(r.payment_id)||r.actor_id!==expected.actor||r.order_id!==expected.order||r.receipt_path!==expected.path||
   !validProofPath(r.receipt_path,expected.actor,expected.order)||typeof r.created!=="boolean"||(expected.reconcile&&r.created)||
   (r.payment_status!=="pending_review"&&r.payment_status!=="succeeded")||
   (typeof r.order_status!=="string"||!["pending_review","paid","packed","shipped","delivered","refunded","refund_requested","cancelled"].includes(r.order_status))||
   (r.whatsapp_number!==null&&typeof r.whatsapp_number!=="string"))throw Error("manual_proof_unverified");
 return {payment_id:r.payment_id,created:r.created,payment_status:r.payment_status,order_status:r.order_status,whatsapp_number:r.whatsapp_number as string|null};
}

/** A read-only RPC response can never authorize the create-only side effects. */
export function assertManualProofReadOnly(raw:unknown,expected:{actor:string;order:string;path:string}){
 const r=raw as Record<string,unknown>|null;
 if(r&&r.state==="absent"&&Object.keys(r).sort().join(",")==="actor_id,order_id,state"&&r.actor_id===expected.actor&&r.order_id===expected.order)return;
 if(!r||Object.keys(r).sort().join(",")!=="actor_id,created,order_id,order_status,payment_id,payment_status,receipt_path"||r.created!==false||!isReceiptIdentifier(r.payment_id)||r.actor_id!==expected.actor||r.order_id!==expected.order||r.receipt_path!==expected.path||!validProofPath(r.receipt_path,expected.actor,expected.order)||(r.payment_status!=="pending_review"&&r.payment_status!=="succeeded")||typeof r.order_status!=="string")throw Error("manual_proof_read_only_unverified");
}
