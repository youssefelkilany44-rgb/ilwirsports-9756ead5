import { ArrowRight, Lock, PackageCheck } from "lucide-react";
import { CheckoutLoadingShell } from "./CheckoutLoadingShell";
import {CheckoutExactReplayForm} from "./CheckoutExactReplayForm";
import type {CheckoutReentryFields} from "@/lib/store/checkout-exact-reentry";
import {useEffect,useRef,useState} from "react";
import {Link} from "@tanstack/react-router";
import {useServerFn} from "@tanstack/react-start";
import {authBoot} from "@/lib/auth-boot";
import {readForCustomer} from "@/lib/store/customer-read-scope";
import {createFreeClaimScopedFetch} from "@/lib/store/free-claim-scoped-fetch";
import {getMemberCheckoutRecoveryJourney} from "@/lib/orders.functions";
import {getGuestCheckoutRecoveryJourney} from "@/lib/guest-checkout.functions";
import {releaseAbandonedWelcomeClaim} from "@/lib/store/welcome-claim-release.functions";
import {readCheckoutCreationIdentity,rememberCheckoutCreation,requireOriginalCheckoutCreationIdentity,ensureCheckoutCreationIdentity,retireCheckoutJourney,parkCheckoutForDifferentQuote,checkoutIdentityStorage,type StoredCheckoutCreation} from "@/lib/store/checkout-creation-identity";
import {parseCheckoutJourneyReply,mayReenterOriginalCheckout,type CheckoutJourneyReply,type CheckoutRecoveryResult} from "@/lib/store/checkout-recovery-contract";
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
 const [retired,setRetired]=useState(false);
 const [starting,setStarting]=useState(false);
 const [settled,setSettled]=useState<CheckoutJourneyReply|null>(null);
 const [originalRequest,setOriginalRequest]=useState<CheckoutJourneyReply["original_request"]>(null);
 const autoChecked=useRef<string|null>(null);
 const running=useRef(false);
 const resumed=useRef<StoredCheckoutCreation|null>(null);
 const memberRead=useServerFn(getMemberCheckoutRecoveryJourney);
 const releaseWelcomeClaim=useServerFn(releaseAbandonedWelcomeClaim);
 const guestRead=useServerFn(getGuestCheckoutRecoveryJourney);
 const storage=()=>checkoutIdentityStorage(guest);
 const assertCurrent=()=>{if(!isCurrent())throw Error("checkout_scope_changed");};
 const loadStored=()=>{
  if(!enabled){setHeld(false);return;}
  if(!isCurrent())return;
  try{
   const attempt=readCheckoutCreationIdentity(storage(),actor,guest);
   setStored(attempt);setStorageFailed(uncertain&&!attempt);setResult(null);setOriginalRequest(null);setRetired(false);setSettled(null);setHeld(!!attempt||uncertain);
  }catch{setStored(null);setStorageFailed(true);setHeld(true);}
 };
 useEffect(()=>{loadStored();},[enabled,actor,revision,guest]);
 useEffect(()=>{if(uncertain){autoChecked.current=null;loadStored();}},[uncertain]);

 const check=async()=>{
  if(!enabled||running.current||!stored||!isCurrent())return;
  running.current=true;setBusy(true);setResult(null);setOriginalRequest(null);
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
   const journey=parseCheckoutJourneyReply(reply,{requestId:captured.creation_request_id,quoteHash:captured.quote_hash,guest,knownOrderId:current.order_id,creationSecret:captured.creation_secret});
   const verified=journey.receipt;
   if("order_id" in verified){
    rememberCheckoutCreation(storage(),actor,guest,captured,verified.order_id);
    setStored({...captured,order_id:verified.order_id});
   }
   if(journey.disposition==="settled"){
    // Never automatically redirect a new purchase to an old paid receipt.
    // The shopper can view the old order or explicitly start another purchase.
    setSettled(journey);setResult(verified);return;
   }
   if(journey.disposition==="closed_unpaid"||journey.disposition==="closed_test"){
    if(!retireCheckoutJourney(storage(),actor,guest,captured,journey))throw Error("checkout_scope_changed");
    resumed.current=null;setStored(null);setResult(null);
    setHeld(false);setRetired(true);return;
   }
   setOriginalRequest(journey.original_request);
   setResult(verified);
  }catch{if(isCurrent())setResult({state:"unavailable",request_id:captured.creation_request_id});}
  finally{running.current=false;if(isCurrent())setBusy(false);}
 };
 // Automatically reconcile once per identity/actor epoch; no payment or
 // creation mutation runs here. Reconnect/explicit retry handles transport loss.
 useEffect(()=>{
  if(!enabled||!stored||!isCurrent())return;
  const key=[actor,revision,guest,stored.creation_request_id,stored.quote_hash].join(":");
  if(autoChecked.current===key)return;
  autoChecked.current=key;void check();
 },[enabled,actor,revision,guest,stored?.creation_request_id,stored?.quote_hash,uncertain]);
 useEffect(()=>{
  if(result?.state!=="unavailable"||!enabled||!stored)return;
  const retry=()=>{if(document.visibilityState==="visible")void check();};
  window.addEventListener("online",retry);document.addEventListener("visibilitychange",retry);
  return ()=>{window.removeEventListener("online",retry);document.removeEventListener("visibilitychange",retry);};
 },[result?.state,enabled,stored?.creation_request_id,actor,revision]);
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
 const continueShopping=()=>{
  if(!settled||!stored||!isCurrent())return false;
  if(!retireCheckoutJourney(storage(),actor,guest,stored,settled))return false;
  resumed.current=null;setStored(null);setSettled(null);setHeld(false);setRetired(true);return true;
 };
 const startDifferentPurchase=async(nextQuoteHash:string)=>{
  // A second click while the first is still in flight is not a failure: the
  // purchase the shopper asked for is already on its way.
  if(running.current)return true;
  if(!stored||!isCurrent())return false;
  running.current=true;setStarting(true);
  try{
   if(!parkCheckoutForDifferentQuote(storage(),actor,guest,stored,result,nextQuoteHash))return false;
   // Explicit abandonment. If a first-purchase welcome claim is still parked on
   // the order being left behind, and the database would abandon that order right
   // now, release the claim so this new checkout is quoted the discount. Failure
   // here must never block the new checkout, so it is swallowed.
   if(!guest&&stored.order_id){
    try{await releaseWelcomeClaim({data:{order_id:stored.order_id}});}catch{/* the new checkout still proceeds */}
   }
   // The actor epoch moved under the await: do not retry in the old scope.
   if(!isCurrent())return false;
   resumed.current=null;setStored(null);setResult(null);setOriginalRequest(null);setSettled(null);setHeld(false);setRetired(true);return true;
  }catch{return false;}
  finally{running.current=false;setStarting(false);}
 };
 return {held,stored,storageFailed,result,busy,starting,check,retrySame,identityForSubmit,guest,retired,originalRequest,settled,continueShopping,startDifferentPurchase};
}

type Recovery=ReturnType<typeof useCheckoutCreationRecovery>;
export function CheckoutCreationRecovery({recovery,onRetry,onReplay,onReplayKnown,canReplayKnown=false,itemsReady=true,currentQuoteHash}:{
 recovery:Recovery;onRetry:()=>void;itemsReady?:boolean;currentQuoteHash?:string|null;
 onReplay:(stored:StoredCheckoutCreation,fields:CheckoutReentryFields)=>Promise<void>;
 onReplayKnown?:(stored:StoredCheckoutCreation,originalRequest?:CheckoutJourneyReply["original_request"])=>Promise<void>;canReplayKnown?:boolean;
}){
 const [reenter,setReenter]=useState(false),[replayBusy,setReplayBusy]=useState(false),[knownFailed,setKnownFailed]=useState(false);
 const replayRunning=useRef(false);
 const automaticReplay=useRef<string|null>(null);
 const [manualOverride,setManualOverride]=useState(false);
 const {stored,storageFailed,result,busy}=recovery;
 const ready=!!stored&&result?.state==="ready"&&result.request_id===stored.creation_request_id&&result.order_id===stored.order_id&&result.quote_hash===stored.quote_hash;
 const differentQuote=!!(ready&&itemsReady&&currentQuoteHash&&/^[a-f0-9]{64}$/.test(currentQuoteHash)&&currentQuoteHash!==stored?.quote_hash);
 const waitForQuote=currentQuoteHash===null;
 const known=ready&&(canReplayKnown||!!recovery.originalRequest)&&!!onReplayKnown;
 // Preserve a deliberate manual fallback after a failed known lookup. If the
 // known body arrives after a render, prefer it over an unsubmitted form.
 const showManual=ready&&(!known||(knownFailed&&manualOverride));
 const runReplay=async(fn:()=>Promise<void>)=>{
  if(replayRunning.current||busy||!ready)throw Error("checkout_replay_unavailable");
  replayRunning.current=true;setReplayBusy(true);
  try{await fn();}finally{replayRunning.current=false;setReplayBusy(false);}
 };
 useEffect(()=>{
  if(recovery.settled||busy||replayBusy||!stored||!result)return;
  if(result.state==="absent"){if(recovery.retrySame())onRetry();return;}
  if(differentQuote||waitForQuote||!known||!onReplayKnown||automaticReplay.current===stored.creation_request_id)return;
  automaticReplay.current=stored.creation_request_id;
  void runReplay(()=>onReplayKnown(stored,recovery.originalRequest)).catch(()=>setKnownFailed(true));
 },[known,stored?.creation_request_id,result?.state,busy,replayBusy,differentQuote,waitForQuote]);
 if(recovery.settled)return <section className="mx-auto max-w-lg space-y-4 px-5 py-12">
  <h1 className="font-display text-2xl font-bold text-pearl">Order already completed</h1>
  <p className="text-sm text-mist">Your previous order is complete. No additional payment is needed for that order.</p>
  {itemsReady&&<button type="button" className="min-h-11 w-full rounded-xl bg-gold px-4 font-semibold text-black" onClick={()=>{if(recovery.continueShopping())onRetry();}}>Start new checkout</button>}
  {!recovery.guest&&recovery.settled.receipt.state==="ready"&&<Link to="/checkout/success" search={{order_id:recovery.settled.receipt.order_id} as any} className="block min-h-11 underline">View previous order</Link>}
  <Link to="/store" onClick={()=>{recovery.continueShopping();}} className="inline-flex min-h-11 items-center underline">Continue shopping</Link>
 </section>;
 if((busy||replayBusy||!result)&&!storageFailed&&!result)return <CheckoutLoadingShell label="Restoring your checkout"/>;
 return <section className="mx-auto max-w-lg space-y-4 px-5 py-6" data-testid="checkout-creation-recovery" aria-busy={busy||replayBusy}>
   <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-gold"><Lock className="h-3.5 w-3.5" aria-hidden="true"/> ILWIR Atelier</p>
   <h1 className="font-display text-2xl font-bold text-pearl">{busy||replayBusy||!result&&!storageFailed?"Restoring your checkout":"Continue your checkout"}</h1>
   <p className="text-sm text-mist" role="status" aria-live="polite">
    {storageFailed?"The saved checkout identity cannot be read. Check your order history or contact support before starting again."
      :!stored?"Checking for a saved checkout..."
      :result?.state==="absent"?"No committed receipt was found for this attempt. Retry the same checkout, with the original details and quote."
      :result?.state==="linked"?"This checkout was recorded and linked to an account. Sign in to see your orders."
      :result?.state==="expired"?"This checkout was recorded, but its guest access has expired. Contact support with the attempt reference."
      :result?.state==="ready"?(recovery.guest?(known?"Your saved order creation is verified. Verify the saved original request before resuming checkout. This check does not determine payment status or authorize payment.":"Your saved order creation is verified. Re-enter the same original details to verify your request. This check does not determine payment status or authorize payment."):(differentQuote?"Your bag is ready for a new purchase. Your earlier order stays separate.":"Your previous checkout is saved. Choose how to continue."))
      :result?.state==="unavailable"?"The receipt could not be verified. Do not start a new checkout."
      :"We are checking your saved order so you can continue safely."}
   </p>
   {stored&&(storageFailed||result?.state==="unavailable"||result?.state==="expired")&&<details className="text-xs text-mist"><summary>Support reference</summary><p className="break-all font-mono">{stored.creation_request_id}</p></details>}
   {result&&"order_id" in result&&(!known||knownFailed||differentQuote||waitForQuote)&&<div className="space-y-3 rounded-2xl border border-border bg-card/70 p-4 text-sm">
    <div className="flex items-start justify-between gap-3">
      <div className="flex items-center gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gold/10 text-gold"><PackageCheck className="h-5 w-5" aria-hidden="true"/></span><div><p className="font-semibold text-pearl">Previous order</p><p className="font-mono text-xs text-mist">#{result.order_id.slice(0,8).toUpperCase()}</p></div></div>
      <p className="shrink-0 font-display font-bold tabular-nums text-pearl">{formatPriceCents(result.total_cents,result.currency)}</p>
    </div>
    <p className="text-xs text-mist">{new Date(result.receipt_at).toLocaleDateString()}</p>
    <p className="text-mist">Check payment status before paying this order again.</p>
    {!recovery.guest&&result.state==="ready"&&<Link className="inline-flex min-h-11 w-full items-center justify-between rounded-xl border border-border px-3 font-semibold text-pearl hover:border-gold/50 focus-visible:outline focus-visible:outline-gold" to="/checkout/success"
      search={{order_id:result.order_id} as any}>View order details <ArrowRight className="h-4 w-4" aria-hidden="true"/></Link>}
   </div>}
   {differentQuote&&currentQuoteHash&&<div className="space-y-3 rounded-2xl border border-gold/30 bg-gold/[0.05] p-4">
    <h2 className="font-display text-base font-semibold text-pearl">New purchase</h2>
    <p className="text-sm text-mist">Continue with the items in your bag. Your previous order and payment stay unchanged.</p>
    <button type="button" disabled={busy||replayBusy||recovery.starting} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-gold px-4 font-semibold text-onyx focus-visible:outline focus-visible:outline-gold" onClick={async()=>{if(await recovery.startDifferentPurchase(currentQuoteHash))onRetry();else setKnownFailed(true);}}>Checkout new items <ArrowRight className="h-4 w-4" aria-hidden="true"/></button>
   </div>}
   {stored&&result?.state==="unavailable"&&<button type="button" disabled={busy||replayBusy} className="min-h-11 rounded-xl border border-border px-4 text-sm" onClick={()=>{
     if(replayRunning.current)return;setReenter(false);setKnownFailed(false);setManualOverride(false);void recovery.check();
   }}>{busy?"Checking receipt…":"Try again"}</button>}
   {known&&stored&&onReplayKnown&&!showManual&&(knownFailed||differentQuote||waitForQuote)&&<button type="button" disabled={busy||replayBusy} className="min-h-11 rounded-xl border border-border px-4 text-sm" onClick={async()=>{
     if(replayRunning.current)return;setKnownFailed(false);setManualOverride(false);
     try{await runReplay(()=>onReplayKnown(stored,recovery.originalRequest));}catch{setKnownFailed(true);}
   }}>{replayBusy?"Verifying original request...":"Verify saved original request"}</button>}
   {knownFailed&&ready&&<p role="alert" className="text-sm">The saved original request could not be verified. No order or payment was started.</p>}
   {knownFailed&&known&&!showManual&&<button type="button" disabled={busy||replayBusy} className="block min-h-11 underline text-sm" onClick={()=>{setManualOverride(true);setReenter(true);}}>Re-enter original details instead</button>}
   {showManual&&stored&&result?.state==="ready"&&(!reenter?<button type="button" disabled={busy||replayBusy} className="min-h-11 rounded-xl border border-border px-4 text-sm" onClick={()=>setReenter(true)}>Resume saved checkout</button>:<CheckoutExactReplayForm key={result.request_id} receipt={result} guest={recovery.guest} itemsReady={itemsReady} onCancel={()=>{setManualOverride(false);setReenter(false);}} onSubmit={fields=>runReplay(()=>onReplay(stored,fields))}/>)}
   {result?.state==="absent"&&<button type="button" disabled={busy||replayBusy} className="min-h-11 rounded-xl border border-border px-4 text-sm" onClick={()=>{if(recovery.retrySame())onRetry();}}>Return to the original checkout</button>}
   <Link to="/orders" className="flex min-h-11 items-center justify-center rounded-xl text-sm font-semibold text-mist underline underline-offset-4">Order history</Link>
 </section>;
}
