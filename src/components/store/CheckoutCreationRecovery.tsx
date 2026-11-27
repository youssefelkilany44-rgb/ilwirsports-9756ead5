import {CheckoutExactReplayForm} from "./CheckoutExactReplayForm";
import type {CheckoutReentryFields} from "@/lib/store/checkout-exact-reentry";
import {useEffect,useRef,useState} from "react";
import {Link} from "@tanstack/react-router";
import {useServerFn} from "@tanstack/react-start";
import {authBoot} from "@/lib/auth-boot";
import {readForCustomer} from "@/lib/store/customer-read-scope";
import {createFreeClaimScopedFetch} from "@/lib/store/free-claim-scoped-fetch";
import {recoverMemberCheckoutCreation} from "@/lib/orders.functions";
import {recoverGuestCheckoutCreation} from "@/lib/guest-checkout.functions";
import {readCheckoutCreationIdentity,rememberCheckoutCreation,requireOriginalCheckoutCreationIdentity,ensureCheckoutCreationIdentity,type StoredCheckoutCreation} from "@/lib/store/checkout-creation-identity";
import {parseCheckoutProofReply,mayReenterOriginalCheckout,type CheckoutRecoveryResult} from "@/lib/store/checkout-recovery-contract";
import {formatPriceCents} from "@/lib/store-pricing";

type Scope={actor:string|null;revision:number;guest:boolean;isCurrent:()=>boolean};

/** Mounted in the parent actor epoch. Do not auto-create an order, initiate a
 * payment or erase a stored attempt when the browser comes back after a loss. */
export function useCheckoutCreationRecovery(enabled:boolean,scope:Scope,uncertain:boolean) {
 const {actor,revision,guest,isCurrent}=scope;
 const [held,setHeld]=useState(enabled);
 const [stored,setStored]=useState<StoredCheckoutCreation|null>(null);
 const [storageFailed,setStorageFailed]=useState(false);
 const [result,setResult]=useState<CheckoutRecoveryResult|null>(null);
 const [busy,setBusy]=useState(false);
 const running=useRef(false);
 const resumed=useRef<StoredCheckoutCreation|null>(null);
 const memberRead=useServerFn(recoverMemberCheckoutCreation);
 const guestRead=useServerFn(recoverGuestCheckoutCreation);
 const storage=()=>guest?window.sessionStorage:window.localStorage;
 const assertCurrent=()=>{if(!isCurrent())throw Error("checkout_scope_changed");};
 const loadStored=()=>{
  if(!enabled){setHeld(false);return;}
  if(!isCurrent())return;
  try{
   const attempt=readCheckoutCreationIdentity(storage(),actor,guest);
   setStored(attempt);setStorageFailed(uncertain&&!attempt);setResult(null);setHeld(!!attempt||uncertain);
  }catch{setStored(null);setStorageFailed(true);setHeld(true);}
 };
 useEffect(()=>{loadStored();},[enabled,actor,revision,guest]);
 useEffect(()=>{if(uncertain)loadStored();},[uncertain]);

 const check=async()=>{
  if(!enabled||running.current||!stored||!isCurrent())return;
  running.current=true;setBusy(true);setResult(null);
  const captured=stored;
  try{
   const latest=readCheckoutCreationIdentity(storage(),actor,guest);
   if(!latest||latest.creation_request_id!==captured.creation_request_id||latest.creation_secret!==captured.creation_secret||latest.quote_hash!==captured.quote_hash)throw Error("checkout_scope_changed");
   const data={creation_request_id:captured.creation_request_id,expected_quote_hash:captured.quote_hash};
   const reply=guest
    ? await guestRead({data:{...data,creation_secret:captured.creation_secret!},fetch:createFreeClaimScopedFetch(actor,assertCurrent)})
    : await readForCustomer({actor,revision,current:()=>({...authBoot.getState(),authConfirmed:isCurrent()}),read:transport=>memberRead({data,...transport})});
   assertCurrent();
   requireOriginalCheckoutCreationIdentity(storage(),actor,guest,captured,captured.quote_hash);
   const current=readCheckoutCreationIdentity(storage(),actor,guest);
   if(!current)throw Error("checkout_scope_changed");
   const verified=parseCheckoutProofReply(reply,{requestId:captured.creation_request_id,quoteHash:captured.quote_hash,guest,knownOrderId:current.order_id});
   if("order_id" in verified){
    rememberCheckoutCreation(storage(),actor,guest,captured,verified.order_id);
    setStored({...captured,order_id:verified.order_id});
   }
   setResult(verified);
  }catch{if(isCurrent())setResult({state:"unavailable",request_id:captured.creation_request_id});}
  finally{running.current=false;if(isCurrent())setBusy(false);}
 };
 // A verified proof can only reopen the ORIGINAL input form. Its creation
 // identity remains pinned through actual submit; it does not authorize payment.
 const retrySame=()=>{
  if(running.current||!isCurrent()||!stored||!mayReenterOriginalCheckout(result,stored.creation_request_id)||result?.state!=="absent")return false;
  try {
   requireOriginalCheckoutCreationIdentity(storage(),actor,guest,stored,stored.quote_hash);
   resumed.current=stored;
   setHeld(false);setResult(null);return true;
  }catch{return false;}
 };
 const identityForSubmit=(quoteHash:string)=>{
  assertCurrent();
  if(held)throw Error("checkout_creation_unresolved");
  return resumed.current
   ? requireOriginalCheckoutCreationIdentity(storage(),actor,guest,resumed.current,quoteHash)
   : ensureCheckoutCreationIdentity(storage(),actor,guest,quoteHash);
 };
 return {held,stored,storageFailed,result,busy,check,retrySame,identityForSubmit,guest};
}

type Recovery=ReturnType<typeof useCheckoutCreationRecovery>;
export function CheckoutCreationRecovery({recovery,onRetry,onReplay,onReplayKnown,canReplayKnown=false,itemsReady=true}:{
 recovery:Recovery;onRetry:()=>void;itemsReady?:boolean;
 onReplay:(stored:StoredCheckoutCreation,fields:CheckoutReentryFields)=>Promise<void>;
 onReplayKnown?:(stored:StoredCheckoutCreation)=>Promise<void>;canReplayKnown?:boolean;
}){
 const [reenter,setReenter]=useState(false),[replayBusy,setReplayBusy]=useState(false),[knownFailed,setKnownFailed]=useState(false);
 const replayRunning=useRef(false);
 const [manualOverride,setManualOverride]=useState(false);
 const {stored,storageFailed,result,busy}=recovery;
 const ready=!!stored&&result?.state==="ready"&&result.request_id===stored.creation_request_id&&result.order_id===stored.order_id&&result.quote_hash===stored.quote_hash;
 const known=ready&&canReplayKnown&&!!onReplayKnown;
 // Preserve a deliberate manual fallback after a failed known lookup. If the
 // known body arrives after a render, prefer it over an unsubmitted form.
 const showManual=ready&&(!known||(knownFailed&&manualOverride));
 const runReplay=async(fn:()=>Promise<void>)=>{
  if(replayRunning.current||busy||!ready)throw Error("checkout_replay_unavailable");
  replayRunning.current=true;setReplayBusy(true);
  try{await fn();}finally{replayRunning.current=false;setReplayBusy(false);}
 };
 return <section className="mx-auto max-w-lg space-y-4 px-5 py-12" data-testid="checkout-creation-recovery">
   <h1 className="font-display text-2xl font-bold text-pearl">Recover your checkout</h1>
   <p className="text-sm text-mist" role="status" aria-live="polite">
    {storageFailed?"The saved checkout identity cannot be read. Check your order history or contact support before starting again."
      :!stored?"Checking for a saved checkout..."
      :result?.state==="absent"?"No committed receipt was found for this attempt. Retry the same checkout, with the original details and quote."
      :result?.state==="linked"?"This checkout was recorded and linked to an account. Sign in to see your orders."
      :result?.state==="expired"?"This checkout was recorded, but its guest access has expired. Contact support with the attempt reference."
      :result?.state==="ready"?(recovery.guest?(known?"Your saved order creation is verified. Verify the saved original request before resuming checkout. This check does not determine payment status or authorize payment.":"Your saved order creation is verified. Re-enter the same original details to verify your request. This check does not determine payment status or authorize payment."):"Your saved order creation is verified. Open the independently authorized receipt; do not pay twice.")
      :result?.state==="unavailable"?"The receipt could not be verified. Do not start a new checkout."
      :"An existing checkout may have been recorded. Verify the same attempt first."}
   </p>
   {stored&&<p className="break-all font-mono text-xs text-mist">Attempt: {stored.creation_request_id}</p>}
   {result&&"order_id" in result&&<div className="rounded-xl border border-border p-4 text-sm">
    <p className="font-semibold">Verified historical checkout receipt</p>
    <p className="break-all text-xs">Order: {result.order_id}</p>
    <p>{formatPriceCents(result.total_cents,result.currency)}{result.payment_mode==="sandbox"?" (sandbox)":""}</p>
    <p className="text-xs">{new Date(result.receipt_at).toLocaleString()}</p>
    <p className="text-mist">This confirms creation only, not payment. No active payment or download access is restored.</p>
    {!recovery.guest&&result.state==="ready"&&<Link className="mt-3 inline-flex min-h-11 items-center underline" to="/checkout/success"
      search={{order_id:result.order_id} as any}>Open authorized order receipt</Link>}
   </div>}
   {stored&&<button type="button" disabled={busy||replayBusy} className="min-h-11 rounded-xl border border-border px-4 text-sm" onClick={()=>{
     if(replayRunning.current)return;setReenter(false);setKnownFailed(false);setManualOverride(false);void recovery.check();
   }}>{busy?"Checking receipt…":"Check saved checkout"}</button>}
   {known&&stored&&onReplayKnown&&!showManual&&<button type="button" disabled={busy||replayBusy} className="min-h-11 rounded-xl border border-border px-4 text-sm" onClick={async()=>{
     if(replayRunning.current)return;setKnownFailed(false);setManualOverride(false);
     try{await runReplay(()=>onReplayKnown(stored));}catch{setKnownFailed(true);}
   }}>{replayBusy?"Verifying original request...":"Verify saved original request"}</button>}
   {knownFailed&&ready&&<p role="alert" className="text-sm">The saved original request could not be verified. No order or payment was started.</p>}
   {knownFailed&&known&&!showManual&&<button type="button" disabled={busy||replayBusy} className="block min-h-11 underline text-sm" onClick={()=>{setManualOverride(true);setReenter(true);}}>Re-enter original details instead</button>}
   {showManual&&stored&&result?.state==="ready"&&(!reenter?<button type="button" disabled={busy||replayBusy} className="min-h-11 rounded-xl border border-border px-4 text-sm" onClick={()=>setReenter(true)}>Verify original request</button>:<CheckoutExactReplayForm key={result.request_id} receipt={result} guest={recovery.guest} itemsReady={itemsReady} onCancel={()=>{setManualOverride(false);setReenter(false);}} onSubmit={fields=>runReplay(()=>onReplay(stored,fields))}/>)}
   {result?.state==="absent"&&<button type="button" disabled={busy||replayBusy} className="min-h-11 rounded-xl border border-border px-4 text-sm" onClick={()=>{if(recovery.retrySame())onRetry();}}>Return to the original checkout</button>}
   <Link to="/orders" className="block min-h-11 underline text-sm">Order history</Link>
 </section>;
}
