import { isReceiptIdentifier } from "@/lib/store/digital-journey-evidence";

export type CreationIdentity = {creation_request_id:string;creation_secret?:string};
export type StoredCheckoutCreation = CreationIdentity & {quote_hash:string;order_id?:string};
type Stored=StoredCheckoutCreation&{expires_at?:number};
/** A guest identity is only useful while they are still at the machine, so it
 * expires two hours after creation. Members are never expired: their identity is
 * scoped to their account rather than to a browser. The stamp is set once at
 * creation and never refreshed; confirming retires the record anyway. Expiry
 * uses the device clock, so a badly wrong clock yields a fresh identity, which
 * is the pre-expiry behaviour rather than a lost order. */
export const GUEST_IDENTITY_TTL_MS=2*60*60*1000;
export function isExpired(value:{expires_at?:number}):boolean{
  return typeof value.expires_at==="number"&&Date.now()>value.expires_at;
}
const same=(a:Stored|null,b:Stored)=>!!a&&a.creation_request_id===b.creation_request_id&&a.creation_secret===b.creation_secret&&a.quote_hash===b.quote_hash&&a.order_id===b.order_id;
type StoragePort = Pick<Storage,"getItem"|"setItem"|"removeItem">;
const hash=(s:unknown):s is string=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);
/** Where a checkout attempt's identity lives between visits.
 *
 * Guests used to keep this in sessionStorage, which dies with the tab, and
 * closing the tab is how most abandoned checkouts end. A returning guest then
 * had no identity at all, so the recovery journey was never called, the
 * recovery card never rendered, and pressing pay created a SECOND order while
 * the first sat unpaid holding a stock reservation.
 *
 * localStorage is the store the cart already uses on this page, so the exposure
 * class is unchanged; a confirmed order still retires the record, and a changed
 * quote still parks it. Members already used localStorage, so this only removes
 * the guest/member asymmetry.
 */
export function checkoutIdentityStorage(guest:boolean):StoragePort {
  if(typeof window==="undefined")throw new Error("checkout_storage_unavailable");
  void guest;
  return window.localStorage;
}
export function checkoutCreationKey(actor:string|null,guest:boolean):string {
  if(actor!==null&&!isReceiptIdentifier(actor))throw new Error("checkout_scope_unavailable");
  if(!guest&&!actor)throw new Error("checkout_scope_unavailable");
  return "ilwir:checkout-creation:v1:"+(guest?"guest:":"member:")+(actor??"anonymous");
}
function parse(raw:string|null,guest:boolean):Stored|null {
  if(raw===null)return null;
  try{
    const v=JSON.parse(raw) as Stored;
    if(!v||!isReceiptIdentifier(v.creation_request_id)||!hash(v.quote_hash)||
       (guest?!hash(v.creation_secret):v.creation_secret!==undefined)||
       (v.order_id!==undefined&&!isReceiptIdentifier(v.order_id))||
       (v.expires_at!==undefined&&(typeof v.expires_at!=="number"||!Number.isFinite(v.expires_at))))throw new Error();
    return v;
  }catch{throw new Error("checkout_creation_unresolved");}
}
export function readCheckoutCreationIdentity(storage:StoragePort,actor:string|null,guest:boolean):StoredCheckoutCreation|null {
 const key=checkoutCreationKey(actor,guest);
 const stored=parse(storage.getItem(key),guest);
 // Deleting on read is the point: an expired record must not be revivable.
 if(stored&&guest&&isExpired(stored)){storage.removeItem(key);return null;}
 return stored;
}
/** One persisted attempt per scoped checkout. Never replace an uncertain attempt
 * merely because cart/price changed, a network response was lost, or a reload occurred.
 * Only a matched confirmed receipt can retire it. No email, address or quote body stored. */
export function ensureCheckoutCreationIdentity(storage:StoragePort,actor:string|null,guest:boolean,quoteHash:string,generateId:()=>string=()=>crypto.randomUUID(),generateSecret:()=>string=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("")):CreationIdentity {
  const key=checkoutCreationKey(actor,guest);
  if(!hash(quoteHash))throw new Error("checkout_quote_unavailable");
  let existing=parse(storage.getItem(key),guest);
  if(existing&&guest&&isExpired(existing)){storage.removeItem(key);existing=null;}
  if(existing){
    if(existing.quote_hash!==quoteHash)throw new Error("checkout_creation_unresolved");
    return {creation_request_id:existing.creation_request_id,...(guest?{creation_secret:existing.creation_secret}:{})};
  }
  const archiveKey=key+":saved:"+quoteHash;
  let archived=parse(storage.getItem(archiveKey),guest);
  if(archived&&guest&&isExpired(archived)){storage.removeItem(archiveKey);archived=null;}
  if(archived){
    if(archived.quote_hash!==quoteHash||!archived.order_id)throw Error("checkout_creation_unresolved");
    storage.setItem(key,JSON.stringify(archived));
    if(!same(parse(storage.getItem(key),guest),archived))throw Error("checkout_creation_unresolved");
    return {creation_request_id:archived.creation_request_id,...(guest?{creation_secret:archived.creation_secret}:{})};
  }
  const v:Stored={creation_request_id:generateId(),quote_hash:quoteHash,...(guest?{creation_secret:generateSecret(),expires_at:Date.now()+GUEST_IDENTITY_TTL_MS}:{})};
  if(!isReceiptIdentifier(v.creation_request_id)||(guest&&!hash(v.creation_secret)))throw new Error("checkout_creation_unavailable");
  storage.setItem(key,JSON.stringify(v));
  // No request if persistence failed or a different writer replaced our record.
  const saved=parse(storage.getItem(key),guest);
  if(!saved||saved.creation_request_id!==v.creation_request_id||saved.creation_secret!==v.creation_secret)throw new Error("checkout_creation_unresolved");
  return {creation_request_id:v.creation_request_id,...(guest?{creation_secret:v.creation_secret}:{})};
}
export function requireOriginalCheckoutCreationIdentity(storage:StoragePort,actor:string|null,guest:boolean,expected:StoredCheckoutCreation,quoteHash:string):CreationIdentity{
 const current=readCheckoutCreationIdentity(storage,actor,guest);
 if(!current||quoteHash!==expected.quote_hash||current.quote_hash!==expected.quote_hash||
   current.creation_request_id!==expected.creation_request_id||current.creation_secret!==expected.creation_secret||
   (expected.order_id!==undefined&&current.order_id!==expected.order_id))throw Error("checkout_creation_unresolved");
 return {creation_request_id:current.creation_request_id,...(guest?{creation_secret:current.creation_secret}:{})};
}
export function rememberCheckoutCreation(storage:StoragePort,actor:string|null,guest:boolean,id:CreationIdentity,orderId:string):void{
  const key=checkoutCreationKey(actor,guest),v=parse(storage.getItem(key),guest);
  if(!v||v.creation_request_id!==id.creation_request_id||v.creation_secret!==id.creation_secret||
     !isReceiptIdentifier(orderId)||(v.order_id!==undefined&&v.order_id!==orderId))throw new Error("checkout_creation_unresolved");
  storage.setItem(key,JSON.stringify({...v,order_id:orderId}));
}
export function retireConfirmedCheckoutCreation(storage:StoragePort,actor:string|null,guest:boolean,confirmedOrderId:string):boolean{
  const key=checkoutCreationKey(actor,guest),v=parse(storage.getItem(key),guest);
  if(!v||!isReceiptIdentifier(confirmedOrderId)||v.order_id!==confirmedOrderId)return false;
  const archiveKey=key+":saved:"+v.quote_hash;
  if(same(parse(storage.getItem(archiveKey),guest),v))storage.removeItem(archiveKey);
  if(!same(parse(storage.getItem(key),guest),v))return false;
  storage.removeItem(key);return true;
}

/** Only retire the exact verified terminal attempt, never a replacement from another tab. */
export function retireCheckoutJourney(storage:StoragePort,actor:string|null,guest:boolean,expected:StoredCheckoutCreation,reply:import("./checkout-recovery-contract").CheckoutJourneyReply):boolean {
 if((reply.disposition!=="closed_unpaid"&&reply.disposition!=="closed_test"&&reply.disposition!=="settled")||reply.receipt.state!=="ready"||
    (reply.disposition==="closed_test"&&reply.receipt.payment_mode!=="sandbox")||reply.receipt.request_id!==expected.creation_request_id||reply.receipt.quote_hash!==expected.quote_hash||
    (expected.order_id!==undefined&&expected.order_id!==reply.receipt.order_id))return false;
 const current=readCheckoutCreationIdentity(storage,actor,guest);
 if(!current||current.creation_request_id!==expected.creation_request_id||current.creation_secret!==expected.creation_secret||
    current.quote_hash!==expected.quote_hash||current.order_id!==reply.receipt.order_id)return false;
 return retireConfirmedCheckoutCreation(storage,actor,guest,reply.receipt.order_id);
}

/** A deliberately different purchase may park a verified creation identity,
 * never discard it or change its order/payment state. Returning to the same
 * quote restores the parked identity instead of generating a duplicate. */
export function parkCheckoutForDifferentQuote(storage:StoragePort,actor:string|null,guest:boolean,expected:StoredCheckoutCreation,receipt:import("./checkout-recovery-contract").CheckoutRecoveryResult|null,nextQuoteHash:string):boolean {
 if(!hash(nextQuoteHash)||nextQuoteHash===expected.quote_hash||receipt?.state!=="ready"||
   receipt.request_id!==expected.creation_request_id||receipt.quote_hash!==expected.quote_hash||
   !expected.order_id||receipt.order_id!==expected.order_id)return false;
 const key=checkoutCreationKey(actor,guest);
 if(!same(parse(storage.getItem(key),guest),expected))return false;
 const archiveKey=key+":saved:"+expected.quote_hash;
 const previous=parse(storage.getItem(archiveKey),guest);
 if(previous&&!same(previous,expected))return false;
 storage.setItem(archiveKey,JSON.stringify(expected));
 if(!same(parse(storage.getItem(archiveKey),guest),expected)||!same(parse(storage.getItem(key),guest),expected))return false;
 storage.removeItem(key);
 return storage.getItem(key)===null;
}
