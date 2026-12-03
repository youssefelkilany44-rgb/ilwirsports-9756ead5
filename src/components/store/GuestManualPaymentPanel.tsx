import { PaymentProviderBranding } from "./PaymentProviderBranding";
import {readCheckoutPaymentBinding} from "@/lib/store/checkout-payment-binding";
import {useRef,useState,useEffect} from "react";
import {Loader2} from "lucide-react";
import {ReceiptReviewNotice,ReceiptUploadGuidance,readReceiptOcrOutcome,type ReceiptOcrOutcome} from "./ReceiptReviewNotice";
import {useQuery} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {getOrderCheckoutRails} from "@/lib/payment-methods.functions";
import {getDuitnowQrPublicUrl,getGuestStoreReceiptUploadUrl,submitGuestStoreDuitNowProof,submitWhatsAppOrderClaim} from "@/lib/orders.functions";
import {useRealtimePaymentMethods} from "@/lib/use-realtime-payment-methods";
import {configuredReceiptStorageOrigin} from "@/lib/store/receipt-upload-origin";
import {verifyReceiptUpload,verifyManualProofReceipt,readReceiptRejection,hasVerifiedManualPayment,readPendingManualProof,rememberPendingManualProof,clearPendingManualProof} from "@/lib/store/checkout-client-evidence";
import {whatsappOrderInquiry} from "@/lib/store/order-contact";
import {openWhatsAppChat} from "@/lib/external-open";
import {track} from "@/lib/analytics";
import {trackAddPaymentInfo} from "@/lib/commerce-events";
import {readStoredCommerceAttribution} from "@/lib/commerce-attribution";
import {resolveShippingRegion} from "@/lib/store-shipping";
import {REGION_DISPLAY_CURRENCY} from "./DeliveryCountrySelect";
import type {GuestOrderResult} from "@/lib/store/guest-checkout-attempt";

type Rail="hitpay"|"whatsapp"|"duitnow";
type Props={order:GuestOrderResult;shippingCountry?:string;selectedCurrency?:string;productIds?:readonly string[];mode:"sandbox"|"live";actorRevision:number;assertCurrent:()=>void;verifyOriginal:(mode:"sandbox"|"live")=>Promise<void>;hitpayBusy:boolean;onHitpay:(mode:"sandbox"|"live",revision?:number)=>void;onReceipt:()=>void};
const labels:Record<Rail,string>={hitpay:"HitPay",whatsapp:"WhatsApp",duitnow:"DuitNow QR"};
export function GuestManualPaymentPanel({order,shippingCountry,selectedCurrency,productIds,mode:initialMode,actorRevision,assertCurrent,verifyOriginal,hitpayBusy,onHitpay,onReceipt}:Props){
 const methods=useRealtimePaymentMethods({domain:"store",productIds,errorToastHandledLocally:true});
 const resolve=useServerFn(getOrderCheckoutRails),getQr=useServerFn(getDuitnowQrPublicUrl),upload=useServerFn(getGuestStoreReceiptUploadUrl),proof=useServerFn(submitGuestStoreDuitNowProof),claim=useServerFn(submitWhatsAppOrderClaim);
 const data={order_id:order.id,guest_token:order.guest_token};
 const rails=useQuery({throwOnError:false,meta:{errorToastHandledLocally:true},queryKey:["checkout-rails","guest",actorRevision,order.id,initialMode],queryFn:async()=>{assertCurrent();const result=await resolve({data:{...data,sync_payment_mode:true as const}});assertCurrent();readCheckoutPaymentBinding(result);return result;},retry:false,staleTime:0,refetchOnWindowFocus:"always",refetchOnReconnect:"always",refetchOnMount:"always"});
 const binding=readCheckoutPaymentBinding(rails.data);
 const mode=binding.expected_mode??initialMode;
 const [selected,setSelected]=useState<Rail|null>(null);
 const [path,setPath]=useState<string|null>(null),[hold,setHold]=useState(false),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const [receiptReview,setReceiptReview]=useState<ReceiptOcrOutcome|null>(null);
 const [recorded,setRecorded]=useState(false),[inquiry,setInquiry]=useState<ReturnType<typeof whatsappOrderInquiry>>(null);
 const active=useRef(false);
 const [submitting,setSubmitting]=useState(false);
 useEffect(()=>{try{const prior=readPendingManualProof(window.localStorage,order.id,order.id);if(prior){setPath(prior);setHold(true);setSelected("duitnow");}}catch{setHold(true);setError("Check your saved order before starting another payment.");}},[order.id]);
 const effectiveCurrency=(selectedCurrency||(shippingCountry?REGION_DISPLAY_CURRENCY[resolveShippingRegion(shippingCountry)]:order.currency)||"MYR").trim().toUpperCase();
 const duitNowEligible=effectiveCurrency==="MYR"&&(order.currency??"MYR").toUpperCase()==="MYR"&&(!shippingCountry||resolveShippingRegion(shippingCountry)==="MY");
 const available=((rails.data?.rails??[]) as Rail[]).filter(r=>r!=="duitnow"||duitNowEligible);
 const displayed=((rails.data?.selected_rails??available) as Rail[]).filter(r=>r!=="duitnow"||duitNowEligible);
 const verified=methods.isOnline&&!methods.isRefreshing&&!methods.isError&&rails.isSuccess&&rails.fetchStatus==="idle";
 const chosen=selected&&displayed.includes(selected)?selected:displayed[0]??null;
 const qr=useQuery({throwOnError:false,meta:{errorToastHandledLocally:true},queryKey:["duitnow-qr","guest",actorRevision,order.id,mode,binding.payment_revision],queryFn:async()=>{assertCurrent();const res=await getQr({data:{...data,...binding}});assertCurrent();return res;},enabled:chosen==="duitnow"&&verified&&available.includes("duitnow")&&!hold&&!recorded,staleTime:0,retry:false,refetchOnMount:"always",refetchOnWindowFocus:"always",refetchOnReconnect:"always"});
 const qrUrl=verified&&available.includes("duitnow")&&qr.isSuccess&&qr.fetchStatus==="idle"&&qr.data?.url&&(mode==="sandbox"?qr.data.url==="/sandbox-duitnow-test.svg":qr.data.url!=="/sandbox-duitnow-test.svg")?qr.data.url:null;
 const qrViewTracked=useRef(false);
 useEffect(()=>{
   if(!qrUrl||qrViewTracked.current)return;
   qrViewTracked.current=true;
   const attr=readStoredCommerceAttribution();
   track("store_duitnow_qr_view",{order_id:order.id,rail:"duitnow",is_guest:true,mode:mode==="sandbox"?"preview":"live",utm_source:attr?.utm_source??null,utm_campaign:attr?.utm_campaign??null});
 },[qrUrl,order.id,mode]);
 const run=async(fn:()=>Promise<void>)=>{if(active.current||hitpayBusy)return;active.current=true;setBusy(true);setError("");try{assertCurrent();await fn();assertCurrent();}catch(e){try{assertCurrent();setError(e instanceof Error?e.message:"Unable to verify payment. Check the saved order.");}catch{console.debug("Guest payment scope ended; no stale UI update.");}}finally{active.current=false;try{assertCurrent();setBusy(false);}catch{console.debug("Guest payment scope ended; no stale UI update.");}}};
 const ready=(rail:Rail)=>{assertCurrent();if(!verified||!available.includes(rail)||hold||recorded||readPendingManualProof(window.localStorage,order.id,order.id))throw Error("Check the saved order before continuing.");};
 const uploadFile=(file:File)=>run(async()=>{ready("duitnow");if(!qrUrl)throw Error("Check the payment QR before uploading.");const ext=file.name.split(".").pop()?.toLowerCase()??"";if(!/^(png|jpe?g|heic|heif)$/.test(ext)||file.size>10*1024*1024||file.size<1)throw Error("Choose a receipt image up to 10 MB.");await verifyOriginal(mode);const signed=verifyReceiptUpload(await upload({data:{...data,ext,...binding}}),order.id,order.id,configuredReceiptStorageOrigin());assertCurrent();if(!signed)throw Error("Receipt upload unavailable.");const response=await fetch(signed.url,{method:"PUT",body:file,headers:{"Content-Type":file.type||"application/octet-stream"},redirect:"error",credentials:"omit"});assertCurrent();if(!response.ok)throw Error("Receipt upload failed.");setPath(signed.path);});
 const sendProof=(reconcile:boolean)=>run(async()=>{setSubmitting(true);try{if(!path)throw Error("Select a receipt.");if(!reconcile){ready("duitnow");await verifyOriginal(mode);const attr=readStoredCommerceAttribution();track("store_duitnow_proof_submit",{order_id:order.id,rail:"duitnow",is_guest:true,mode:mode==="sandbox"?"preview":"live",utm_source:attr?.utm_source??null,utm_campaign:attr?.utm_campaign??null});trackAddPaymentInfo({value:order.total_cents/100,currency:order.currency,items:[]});rememberPendingManualProof(window.localStorage,order.id,order.id,path);setHold(true);}const response=await proof({data:{...data,receipt_path:path,reconcile_only:reconcile,...binding}});assertCurrent();const rejection=!reconcile?readReceiptRejection(response,{actor:order.id,order:order.id,path}):null;if(rejection){clearPendingManualProof(window.localStorage,order.id,order.id,path);setHold(false);setPath(null);setError(rejection);return;}const verifiedProof=verifyManualProofReceipt(response,{actor:order.id,order:order.id,path,reconcile});clearPendingManualProof(window.localStorage,order.id,order.id,path);setHold(false);setRecorded(true);if(verifiedProof.payment_status==="succeeded"||verifiedProof.order_status!=="pending_review"){onReceipt();return;}setReceiptReview(readReceiptOcrOutcome(response));}finally{try{assertCurrent();setSubmitting(false);}catch{console.debug("Guest payment scope ended; no stale submission update.");}}});
 const sendWhatsApp=()=>run(async()=>{ready("whatsapp");await verifyOriginal(mode);const attr=readStoredCommerceAttribution();track("store_whatsapp_click",{context:"guest_checkout",order_id:order.id,rail:"whatsapp",is_guest:true,mode:mode==="sandbox"?"preview":"live",utm_source:attr?.utm_source??null,utm_campaign:attr?.utm_campaign??null});trackAddPaymentInfo({value:order.total_cents/100,currency:order.currency,items:[]});const result=await claim({data:{...data,...binding}});assertCurrent();if(!hasVerifiedManualPayment(result))throw Error("Check your saved order before trying again.");setRecorded(true);const target=mode==="live"?whatsappOrderInquiry(result.whatsapp_number,order.id):null;setInquiry(target);if(target)try{openWhatsAppChat(target,{context:"whatsapp_checkout"});}catch{console.warn("WhatsApp handoff unavailable; recorded order remains in review.");}});
 const disabled=busy||hitpayBusy||!verified||hold||recorded;
 return <section className="space-y-4 rounded-2xl border border-border bg-card p-4">
  <h2 className="font-semibold text-pearl">Payment method</h2>
  {!recorded&&!hold&&<div className="grid grid-cols-1 gap-2 sm:grid-cols-3">{displayed.map(rail=><button key={rail} type="button" disabled={disabled||!available.includes(rail)} aria-pressed={chosen===rail} onClick={()=>{setSelected(rail);setError("");}} className={("rounded-xl border p-3 text-sm font-semibold disabled:opacity-50 "+(chosen===rail?"border-emerald-400 bg-emerald-500/10 text-emerald-300":"border-border text-pearl"))}>{labels[rail]}</button>)}</div>}
  {!recorded&&!hold&&rails.data?.hold_reason==="mode_changed"&&<div role="status" className="space-y-2 rounded-xl border border-[var(--banner-warning-border)] bg-[var(--banner-warning-bg)] p-3 text-xs text-[var(--banner-warning-fg)]"><p>An earlier payment is still linked to this order in a previous payment mode. Check its status before making another payment.</p><button type="button" onClick={()=>{assertCurrent();onReceipt();}} className="inline-flex min-h-11 items-center rounded-lg border border-current/30 px-3 font-semibold underline">Check existing payment status</button></div>}
  {!recorded&&!hold&&!available.length&&!rails.data?.hold_reason&&<div className="space-y-2"><p className="text-sm text-mist">{rails.isPending||rails.isFetching?"Checking payment options":rails.isError?"Payment options unavailable. Try again.":Array.isArray((rails.data as any)?.limited_by)&&(rails.data as any).limited_by.length>0?"Items in this order require different payment methods and cannot be paid together in one checkout.":"No payment method is currently available for this order."}</p>{Array.isArray((rails.data as any)?.limited_by)&&(rails.data as any).limited_by.length>0&&<ul className="list-disc pl-5 text-xs text-mist">{((rails.data as any).limited_by as Array<{title?:string;product_id?:string;reason?:string}>).map((item,idx)=><li key={item.product_id??idx}>{item.title??"Item"}{item.reason?` — ${item.reason}`:""}</li>)}</ul>}</div>}
  {rails.isError&&!recorded&&!hold&&<button type="button" onClick={()=>void rails.refetch()} className="inline-flex min-h-11 items-center text-sm underline">Try again</button>}
  {!recorded&&!hold&&displayed.includes("hitpay")&&<PaymentProviderBranding currency={effectiveCurrency}/>}
  {!recorded&&!hold&&chosen==="hitpay"&&<button type="button" disabled={disabled||!available.includes("hitpay")} className="min-h-12 w-full rounded-xl bg-emerald-500 p-3 font-semibold text-black disabled:opacity-50" onClick={()=>{try{ready("hitpay");trackAddPaymentInfo({value:order.total_cents/100,currency:order.currency,items:[]});onHitpay(mode,binding.payment_revision);}catch(e){setError(e instanceof Error?e.message:"Payment unavailable");}}}>{hitpayBusy?"Preparing payment":"Continue to secure payment"}</button>}
  {!recorded&&!hold&&chosen==="whatsapp"&&<button type="button" disabled={disabled||!available.includes("whatsapp")} onClick={()=>void sendWhatsApp()} className="min-h-12 w-full rounded-xl bg-emerald-500 p-3 font-semibold text-black disabled:opacity-50">Continue with WhatsApp</button>}
  {!recorded&&!hold&&mode==="sandbox"&&!rails.data?.hold_reason&&chosen!=="duitnow"&&available.length>0&&<p className="text-center text-[11px] text-mist">Test payment · no real charge</p>}
  {!recorded&&!hold&&chosen==="duitnow"&&<div className="space-y-3">
    <p className="text-center text-sm text-mist">{mode==="sandbox"?"Test QR - no real transfer":"Scan to pay "+(order.total_cents/100).toFixed(2)+" "+order.currency}</p>
    <div className="mx-auto flex aspect-square max-w-[240px] items-center justify-center rounded-2xl bg-white p-3">{qrUrl?<img src={qrUrl} alt="DuitNow QR" className="w-full object-contain"/>:<span className="text-sm text-zinc-600">{rails.data?.hold_reason==="mode_changed"?"Check the earlier payment before transferring":qr.isError?"QR unavailable":"Checking QR"}</span>}</div>
    {qrUrl&&<a href={qrUrl} download="duitnow-qr.png" onClick={()=>{const attr=readStoredCommerceAttribution();track("store_duitnow_qr_download",{order_id:order.id,rail:"duitnow",is_guest:true,mode:mode==="sandbox"?"preview":"live",utm_source:attr?.utm_source??null,utm_campaign:attr?.utm_campaign??null});}} className="block min-h-11 text-center text-sm text-emerald-400 underline">Download QR</a>}
    {!qrUrl&&available.includes("duitnow")&&!qr.isFetching&&<button type="button" onClick={()=>void qr.refetch()} className="min-h-11 text-sm underline">Retry QR</button>}
    <ReceiptUploadGuidance mode={mode} attached={!!path}/>
    <label className="block text-sm font-semibold text-pearl">Upload payment receipt<input type="file" accept="image/png,image/jpeg,image/heic,image/heif,.heic,.heif" disabled={disabled||!qrUrl} onChange={e=>{const f=e.target.files?.[0];if(f)void uploadFile(f);e.currentTarget.value="";}} className="mt-2 block w-full text-sm"/></label>
    <button type="button" aria-busy={submitting} disabled={disabled||!available.includes("duitnow")||!path||!qrUrl} onClick={()=>void sendProof(false)} className="min-h-12 w-full rounded-xl bg-emerald-500 p-3 font-semibold text-black disabled:opacity-50">{submitting?<span className="inline-flex items-center gap-2"><Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none"/>Checking receipt…</span>:"Submit receipt for review"}</button>
  </div>}
  {hold&&!recorded&&<div className="space-y-2"><p className="text-sm text-mist">Check whether the saved receipt has already been submitted.</p><button type="button" disabled={busy||!path} onClick={()=>void sendProof(true)} className="min-h-11 w-full rounded-xl border border-border p-2">Check receipt status</button></div>}
  {recorded&&<div role="status" className="space-y-2">{receiptReview?<ReceiptReviewNotice outcome={receiptReview} mode={mode}/>:<p className="font-semibold">Payment request recorded - awaiting review</p>}<p className="text-sm text-mist">{mode==="sandbox"?"No real payment or external message was sent.":"Your order is saved for admin review."}</p>{inquiry&&<a href={inquiry.url} className="block text-sm underline">Open WhatsApp</a>}</div>}
  {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
  <button type="button" disabled={busy||hitpayBusy} onClick={()=>{assertCurrent();onReceipt();}} className="min-h-11 w-full text-sm underline text-mist">Check saved order status</button>
 </section>;
}
