import {useState} from "react";
import {useServerFn} from "@tanstack/react-start";
import {useQuery} from "@tanstack/react-query";
import {sendCompliantMarketingCampaign} from "@/lib/email/marketing-send.functions";
import {listEmailCampaigns,cancelEmailCampaign} from "@/lib/email/marketing-campaign-control.functions";
import {useI18n} from "@/lib/i18n";

const field="min-h-11 w-full rounded-md border border-border bg-background px-3 py-2 text-sm";
const btn="min-h-11 rounded-md border border-border px-4 py-2 text-sm font-semibold disabled:opacity-50";
type Preview={confirm_token:string;preview:{title:string;body:string;url:string|null;audience_type:string;consented_recipients:number;daily_cap_suppressed:number;other_suppressed:number;eligible_recipients:number;quiet_hours_deferred:boolean;scheduled_for:string|null;activation:string}};
function mytTime(iso:string|null){return iso?new Intl.DateTimeFormat("en-MY",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kuala_Lumpur"}).format(new Date(iso))+" MYT":"Next allowed worker tick";}
export function MarketingEmailCampaignPanel(){
 const {locale}=useI18n();
 const send=useServerFn(sendCompliantMarketingCampaign),list=useServerFn(listEmailCampaigns),cancel=useServerFn(cancelEmailCampaign);
 const q=useQuery({queryKey:["marketing-email-campaigns"],queryFn:()=>list({data:{limit:20}}),refetchInterval:30000});
 const [title,setTitle]=useState(""),[body,setBody]=useState(""),[url,setUrl]=useState(""),[audience,setAudience]=useState<"all"|"store_buyers">("store_buyers"),[date,setDate]=useState("");
 const [preview,setPreview]=useState<Preview|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[cancelPreview,setCancelPreview]=useState<{id:string;title:string;token:string}|null>(null);
 const edit=(fn:()=>void)=>{fn();setPreview(null);setNotice("");};
 const command=()=>({title:title.trim(),body:body.trim(),url:url.trim()||null,audience:{type:audience},locale,scheduled_at:date?new Date(date+":00+08:00").toISOString():null});
 async function request(confirm=false){
  setBusy(true);setNotice("");
  try{
   const r=await send({data:{...command(),confirm_token:confirm?preview?.confirm_token:undefined}});
   if(r.mode==="preview"){setPreview(r as Preview);}
   else{setPreview(null);setNotice("Queue receipt recorded. Check current campaign status below; no email delivery is claimed.");await q.refetch();}
  }catch{setPreview(null);setNotice("Operation not confirmed. Refresh receipts and request a new preview before retrying.");}
  finally{setBusy(false);}
 }
 async function cancelRequest(id:string,token?:string){
  setBusy(true);setNotice("");
  try{const r=await cancel({data:{id,confirm_token:token}});if(r.mode==="preview")setCancelPreview({id,title:r.title,token:r.confirm_token});else{setCancelPreview(null);setNotice("Cancellation recorded. Any in-flight provider outcome may still need reconciliation.");await q.refetch();}}
  catch{setCancelPreview(null);setNotice("Cancellation not confirmed. Refresh before retrying.");}finally{setBusy(false);}
 }
 return <section className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-6" aria-labelledby="email-campaign-heading">
  <div><h2 id="email-campaign-heading" className="text-lg font-bold">Email marketing</h2><p className="text-sm text-muted-foreground">Separate from push campaigns. Only opted-in recipients, one email per rolling 24 hours across known promotional contacts, and quiet hours 22:00–08:00 MYT. Provider acceptance is not inbox delivery.</p></div>
  <div className="grid gap-3 sm:grid-cols-2">
   <label className="space-y-1 text-sm">Subject<input className={field} value={title} maxLength={120} disabled={busy} onChange={e=>edit(()=>setTitle(e.target.value))}/></label>
   <label className="space-y-1 text-sm">Audience<select className={field} value={audience} disabled={busy} onChange={e=>edit(()=>setAudience(e.target.value as typeof audience))}><option value="store_buyers">Store buyers with email consent</option><option value="all">All email-consented accounts</option></select></label>
   <label className="space-y-1 text-sm sm:col-span-2">Message<textarea className={field+" min-h-28"} value={body} maxLength={1000} disabled={busy} onChange={e=>edit(()=>setBody(e.target.value))}/></label>
   <label className="space-y-1 text-sm">ILWIR link (optional)<input className={field} value={url} placeholder="/store" disabled={busy} onChange={e=>edit(()=>setUrl(e.target.value))}/></label>
   <label className="space-y-1 text-sm">Schedule (Malaysia time, optional)<input className={field} type="datetime-local" value={date} disabled={busy} onChange={e=>edit(()=>setDate(e.target.value))}/></label>
  </div>
  <button className={btn} disabled={busy||!title.trim()||!body.trim()} onClick={()=>void request()}>Preview exact audience</button>
  {preview&&<div className="space-y-2 rounded-md border border-border p-3 text-sm">
   <p className="font-semibold break-words">{preview.preview.title}</p><p className="whitespace-pre-wrap break-words">{preview.preview.body}</p>
   <p>Consented {preview.preview.consented_recipients} · capped {preview.preview.daily_cap_suppressed} (24h); other excluded {preview.preview.other_suppressed} · eligible {preview.preview.eligible_recipients}</p>
   <p>Scheduled: {mytTime(preview.preview.scheduled_for)}</p>
   <p className="text-muted-foreground">{preview.preview.activation==="enabled"?"Approval binds this exact audience and content.":"Email campaign activation is disabled; preview only."}</p>
   <button className={btn+" bg-primary text-primary-foreground"} disabled={busy||preview.preview.activation!=="enabled"||!preview.preview.eligible_recipients} onClick={()=>void request(true)}>Approve and queue {preview.preview.eligible_recipients} emails</button>
  </div>}
  {notice&&<p role="status" className="text-sm">{notice}</p>}
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Campaign receipts</h3><button className={btn} disabled={q.isFetching} onClick={()=>void q.refetch()}>Refresh</button></div>
  {q.isError?<p role="alert" className="text-sm">Campaign receipts unavailable.</p>:q.isLoading?<p className="text-sm">Loading receipts…</p>:q.data?.campaigns.length===0?<p className="text-sm text-muted-foreground">No approved campaigns recorded.</p>:q.data?.campaigns.map(r=><div key={r.id} className="space-y-1 rounded-md border border-border p-3 text-sm">
   <div className="flex flex-wrap items-center justify-between gap-2"><span className="break-words font-medium">{r.title}</span><span>{r.status}</span></div>
   <p className="text-muted-foreground">{mytTime(r.scheduled_for)} · {r.receipt_state}</p><p>Approved {r.approved_recipients??"—"} · accepted {r.provider_accepted??"—"} · skipped {r.skipped??"—"} · failed {r.failed??"—"} · ambiguous {r.ambiguous??"—"}{r.lease_pending?" · in flight":""}</p>
   {["queued","sending"].includes(r.status)&&r.receipt_state==="recorded"&&<button className={btn} disabled={busy} onClick={()=>void cancelRequest(r.id)}>Preview cancellation</button>}
   {cancelPreview?.id===r.id&&<div className="space-y-1"><p>Stop future attempts for {cancelPreview.title}? In-flight sends cannot be recalled.</p><button className={btn} disabled={busy} onClick={()=>void cancelRequest(r.id,cancelPreview.token)}>Confirm cancellation</button><button className={btn+" ml-2"} onClick={()=>setCancelPreview(null)}>Keep</button></div>}
  </div>)}
 </section>;
}
