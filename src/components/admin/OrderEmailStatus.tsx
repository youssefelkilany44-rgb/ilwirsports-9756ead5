import { useRef, useState } from "react";
import { RefreshCw } from "lucide-react";

export type OrderEmailJob = {
  id: string;
  kind: string;
  status: string;
  attempts?: number;
  created_at?: string;
  next_attempt_at?: string;
  last_error?: string | null;
};
type Delivery = {state:string; jobs?:OrderEmailJob[]};
export type ReceiptLog = {state:"ready"|"unavailable"|"not_applicable"; rows:{status:string;created_at:string;error_message?:string|null}[]};

const jobCopy: Record<string,{label:string;detail:string; tone:string}> = {
  queued: {label:"Queued",detail:"Waiting for the email worker to make an attempt.",tone:"text-amber-200"},
  sending: {label:"Sending",detail:"The worker is processing this email. Delivery is not confirmed.",tone:"text-sky-200"},
  accepted: {label:"Provider accepted",detail:"The email provider accepted the send request. Inbox delivery is not confirmed.",tone:"text-emerald-300"},
  suppressed: {label:"Suppressed",detail:"The worker did not send this message because a delivery or recipient rule prevented it.",tone:"text-amber-200"},
  failed: {label:"Failed",detail:"The delivery job failed. Retry queues another attempt; it does not create a payment or order.",tone:"text-rose-300"},
};
const unknown = {label:"Status unverified",detail:"The recorded status is not recognized. Refresh or investigate before taking action.",tone:"text-muted-foreground"};
function dateText(value:string|number|undefined) {
  if(value===undefined||value===null||value===0)return null;
  const date=new Date(value);
  return Number.isFinite(date.getTime())?{iso:date.toISOString(),label:date.toLocaleString()}:null;
}
function reasonCopy(reason:string|null|undefined) {
  if(reason==="recipient_role_changed")return "Recipient is no longer authorized to receive this merchant alert.";
  if(reason==="buyer_contact_missing")return "No eligible customer email address is available.";
  if(reason==="guest_welcome_suppressed_after_receipt")return "The receipt was accepted; the follow-up sign-in message was suppressed.";
  if(reason==="suppressed")return "The email provider or recipient policy suppressed the message.";
  if(reason==="store_paid_payment_not_captured")return "No captured payment was verified for this order.";
  if(reason==="store_paid_payment_mismatch"||reason==="store_paid_attempt_mismatch")return "Payment details could not be verified against the order.";
  if(reason==="store_paid_guest_welcome_unavailable_after_receipt")return "The receipt was accepted, but the guest sign-in message could not be completed.";
  return reason?"The worker recorded an unsuccessful attempt. Review the email health dashboard for details.":null;
}

export function OrderEmailStatus({delivery,receiptLog,orderStatus,isGuest,isFetching,checkedAt,onRefresh,onRetry,retryPending}:{
  delivery?:Delivery;receiptLog?:ReceiptLog;orderStatus:string;isGuest:boolean;isFetching:boolean;checkedAt:number;
  onRefresh:()=>Promise<"ready"|"unavailable">;
  onRetry:(id:string)=>void;retryPending:boolean;
}) {
  const [manual,setManual]=useState<"idle"|"checking"|"ready"|"unavailable"|"failed">("idle");
  const active=useRef(false);
  const checking=isFetching||manual==="checking";
  const lastChecked=dateText(checkedAt);
  const available=delivery?.state==="ready"&&Array.isArray(delivery.jobs);
  const jobs=available?delivery.jobs!:[];

  async function refresh(){
    if(active.current||checking)return;
    active.current=true;setManual("checking");
    try{setManual(await onRefresh());}
    catch{setManual("failed");}
    finally{active.current=false;}
  }

  return <div className="space-y-3 text-xs" data-testid="order-email-status">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-muted-foreground">Order email jobs refresh automatically while this page is open.</p>
      <button type="button" onClick={()=>void refresh()} disabled={checking} aria-busy={checking}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 text-foreground hover:border-emerald-400/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 disabled:opacity-50">
        <RefreshCw aria-hidden="true" className={`h-4 w-4 ${checking?"animate-spin":""}`}/>
        {checking?"Checking status…":"Refresh status"}
      </button>
    </div>
    <div role="status" aria-live="polite" className="space-y-1 text-muted-foreground">
      {checking?<p>Checking the latest order email records…</p>:
        manual==="ready"&&available?<p className="text-emerald-300">Email status refreshed.</p>:
        manual==="unavailable"||manual==="ready"&&!available?<p className="text-amber-200">Email status is unavailable. Try refreshing again.</p>:null}
      {lastChecked?<p>Last order check: <time dateTime={lastChecked.iso}>{lastChecked.label}</time></p>:<p>Last order check: not yet verified</p>}
    </div>
    {!checking&&manual==="failed"&&<p role="alert" className="text-rose-300">Couldn't refresh email status. Try again.</p>}
    {!available?<p className="text-amber-200">Email job records are unavailable. Refresh to try again. This does not prove that no emails were sent.</p>:
      jobs.length===0?<p className="text-muted-foreground">{orderStatus==="paid"?"No paid-order email jobs are recorded. Older, free, or test orders may not have these jobs. Check the order history before taking action.":"No paid-order email jobs are recorded for this order."}</p>:
      jobs.map(job=>{
        const copy=Object.prototype.hasOwnProperty.call(jobCopy,job.status)?jobCopy[job.status]:unknown;
        const created=dateText(job.created_at),next=dateText(job.next_attempt_at);
        const reason=reasonCopy(job.last_error);
        return <div key={job.id} className="rounded-lg border border-border/60 p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="font-medium text-foreground">{job.kind==="merchant_email"?"Merchant alert":job.kind==="buyer_receipt"?(isGuest?"Customer receipt and sign-in":"Customer receipt"):"Email job"}</p>
            <span className={`font-semibold ${copy.tone}`}>{copy.label}</span>
          </div>
          <p className="mt-1 text-muted-foreground">{copy.detail}</p>
          {created&&<p className="mt-1 text-muted-foreground">Created: <time dateTime={created.iso}>{created.label}</time></p>}
          {Number.isInteger(job.attempts)&&job.attempts!>=0&&<p className="mt-1 text-muted-foreground">Recorded attempts: {job.attempts}</p>}
          {job.status==="queued"&&next&&<p className="mt-1 text-muted-foreground">Next scheduled attempt: <time dateTime={next.iso}>{next.label}</time></p>}
          {reason&&(job.status==="failed"||job.status==="suppressed"||job.status==="queued")&&<p className="mt-1 text-amber-200">{reason}</p>}
          {job.status==="failed"&&<button type="button" disabled={retryPending||checking} onClick={()=>onRetry(job.id)}
            className="mt-2 min-h-11 rounded-lg border border-amber-400/40 px-3 text-amber-200 hover:bg-amber-500/10 disabled:opacity-50">Retry email</button>}
        </div>;
      })}
    {receiptLog&&receiptLog.state!=="not_applicable"&&<div className="rounded-lg border border-border/60 p-3" data-testid="free-claim-receipt-log">
      <p className="font-medium text-foreground">Free-claim receipt</p>
      {receiptLog.state==="unavailable"?<p className="mt-1 text-amber-200">The send log could not be read for this order. This does not prove no receipt was sent.</p>:
        receiptLog.rows.length===0?<p className="mt-1 text-amber-200">No receipt is recorded in the send log for this customer since the claim.</p>:
        receiptLog.rows.map((r,i)=>{const when=dateText(r.created_at);return <p key={i} className="mt-1 text-muted-foreground">
          <span className={r.status==="sent"?"font-semibold text-emerald-300":"font-semibold text-amber-200"}>{r.status==="sent"?"Receipt sent":r.status==="suppressed"?"Receipt suppressed":"Receipt "+r.status}</span>
          {when&&<> · <time dateTime={when.iso}>{when.label}</time></>}
        </p>;})}
      <p className="mt-1 text-muted-foreground">Matched by customer address and time, since the send log has no order id.</p>
    </div>}
    <p className="text-muted-foreground">A provider acceptance is not proof of delivery. Delivered or bounced outcomes are not shown unless verified for the specific message.</p>
  </div>;
}
