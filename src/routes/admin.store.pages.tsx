import {createFileRoute} from "@tanstack/react-router";
import {useServerFn} from "@tanstack/react-start";
import {useState,useRef,useEffect} from "react";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {toast} from "sonner";
import QRCode from "qrcode";
import {VisualPageEditor} from "@/components/admin/VisualPageEditor";
import {defaultDocument,pageKind,pageSlug,visualDocumentSchema,type VisualDocument} from "@/lib/store/visual-page";
import {type PageMutation,type PageState,type PageReceipt,livePageAction} from "@/lib/store/visual-page-input";
import {listVisualPagesFn,getVisualPageFn,previewVisualPageFn,confirmVisualPageFn,getVisualPageReceiptFn,readLiveVisualPageFn} from "@/lib/store/visual-page.functions";
import {getMyStorePerms} from "@/lib/store-admin.functions";
import {brandedUrl} from "@/lib/routes";

export const Route=createFileRoute("/admin/store/pages")({component:VisualPages});
const button="inline-flex min-h-11 items-center justify-center rounded-lg border border-border px-3 py-2 text-sm hover:border-emerald-500 disabled:opacity-40 focus-visible:outline";
const input="min-h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2 text-sm";
type OpenPage={page:PageState;document:VisualDocument;history:{revision:number;created_at:string}[]};
function VisualPages(){
 const list=useServerFn(listVisualPagesFn),get=useServerFn(getVisualPageFn),preview=useServerFn(previewVisualPageFn),apply=useServerFn(confirmVisualPageFn),receipt=useServerFn(getVisualPageReceiptFn),live=useServerFn(readLiveVisualPageFn),perms=useServerFn(getMyStorePerms);
 const qc=useQueryClient();
 const [search,setSearch]=useState(""),[offset,setOffset]=useState(0);
 const pages=useQuery({queryKey:["visual-pages",offset,search],queryFn:()=>list({data:{offset,search}})});
 const permission=useQuery({queryKey:["visual-pages-permissions"],queryFn:()=>perms()});
 const canPublish=permission.data?.perms?.deploy===true;
 const [current,setCurrent]=useState<OpenPage|null>(null),[doc,setDoc]=useState<VisualDocument|null>(null);
 const [newTitle,setNewTitle]=useState(""),[newSlug,setNewSlug]=useState(""),[kind,setKind]=useState<(typeof pageKind._type)>("landing");
 const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
 const [schedule,setSchedule]=useState(""),[revision,setRevision]=useState(1),[template,setTemplate]=useState("");
 const [pending,setPending]=useState<{request:PageMutation;token:string;before:PageState|null}|null>(null);
 const [lastReceipt,setLastReceipt]=useState<PageReceipt|null>(null);
 const [uncertain,setUncertain]=useState<string|null>(null);
 const [share,setShare]=useState<{url:string;whatsapp:string;qr:string;revision:number}|null>(null),[campaign,setCampaign]=useState("");
 const lock=useRef(false);
 const dirty=!!current&&!!doc&&JSON.stringify(current.document)!==JSON.stringify(doc);
 useEffect(()=>{if(!dirty)return;const guard=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=""};window.addEventListener("beforeunload",guard);return()=>window.removeEventListener("beforeunload",guard)},[dirty]);
 async function run(fn:()=>Promise<void>){
  if(lock.current)return;lock.current=true;setBusy(true);setError(null);
  try{await fn()}catch(e){setError(e instanceof Error?e.message:"Page operation failed.")}
  finally{lock.current=false;setBusy(false)}
 }
 async function open(id:string){
  const data=await get({data:{id}});
  setCurrent(data);setDoc(data.document);setRevision(data.page.draft_revision);setShare(null);
 }
 function select(id:string){if(!dirty||confirm("Discard unsaved changes?"))void run(()=>open(id))}
 async function prepare(request:PageMutation){
  setLastReceipt(null);setUncertain(null);setShare(null);
  const result=await preview({data:request});setPending(result);
 }
 async function execute(){
  if(!pending)return;
  const request=pending.request;
  try {
   const result=await apply({data:{request,token:pending.token}});
   setLastReceipt(result);setPending(null);setUncertain(null);
   await qc.invalidateQueries({queryKey:["visual-pages"]});
   await open(result.page.id);
   toast.success("Page operation committed");
  }catch(e){
   setUncertain(request.requestId);throw e;
  }
 }
 async function recover(){
  if(!uncertain)return;
  const result=await receipt({data:{id:uncertain}});
  if(!result){setError("No receipt found yet. Do not assume the mutation failed. Refresh or check again.");return;}
  setLastReceipt(result);setPending(null);setUncertain(null);
  await qc.invalidateQueries({queryKey:["visual-pages"]});await open(result.page.id);
 }
 function create(duplicate:boolean){
  void run(async()=>{
   if(dirty)throw new Error("Save or discard the current draft first.");
   if(!pageSlug.safeParse(newSlug).success)throw new Error("Use a unique lowercase slug, e.g. winter-training.");
   const content=duplicate&&current?visualDocumentSchema.parse({...current.document,title:newTitle}):defaultDocument(newTitle);
   await prepare({id:crypto.randomUUID(),expected:0,requestId:crypto.randomUUID(),action:"create",slug:newSlug,kind,document:content});
  });
 }
 function action(action:PageMutation["action"]){
  if(!current||!doc)return;
  void run(async()=>{
   if(action!=="save"&&dirty)throw new Error("Save or discard unsaved changes first.");
   const request:PageMutation={id:current.page.id,expected:current.page.version,requestId:crypto.randomUUID(),action};
   if(action==="save")request.document=visualDocumentSchema.parse(doc);
   if(action==="restore"||action==="rollback")request.targetRevision=revision;
   if(action==="schedule"){const date=new Date(schedule);if(!Number.isFinite(date.valueOf()))throw new Error("Choose a publication time.");request.publishAt=date.toISOString();}
   await prepare(request);
  })
 }
 async function shareLive(){
  if(!current)return;
  const released=await live({data:{slug:current.page.slug}});
  if(!released)throw new Error("This page has no public release.");
  const url=new URL(brandedUrl("/pages/"+released.slug));
  if(campaign.trim()){
   if(!/^[a-z0-9_-]{1,64}$/i.test(campaign))throw new Error("Campaign name must be 1–64 letters, numbers, underscores or hyphens.");
   url.searchParams.set("utm_source","ilwir");url.searchParams.set("utm_medium","share");url.searchParams.set("utm_campaign",campaign);
  }
  const whatsapp="https://wa.me/?text="+encodeURIComponent(released.document.title+" | ILWIR SPORTS\n"+url.href);
  setShare({url:url.href,whatsapp,qr:await QRCode.toDataURL(url.href,{width:240,margin:2,errorCorrectionLevel:"M"}),revision:released.revision});
 }
 const disabled=busy||!!pending;
 return <main className="min-w-0 space-y-4 p-3 sm:p-6">
  <header><h1 className="font-display text-2xl font-bold">Visual pages</h1><p className="text-sm text-muted-foreground">Create independent landing, campaign, FAQ and policy pages. Templates remain private. Every release is an exact saved revision.</p></header>
  {error&&<p role="alert" className="break-words rounded-lg border border-rose-500/50 p-3 text-sm text-rose-300">{error}</p>}
  {uncertain&&<button type="button" disabled={busy} className={button} onClick={()=>void run(recover)}>Recover mutation receipt</button>}
  {lastReceipt&&<p role="status" className="break-all rounded-lg border border-emerald-500/40 p-3 text-xs">Committed {lastReceipt.action} · version {lastReceipt.page.version} · receipt {lastReceipt.request_id}</p>}
  <div className="grid gap-3 lg:grid-cols-2">
   <section className="min-w-0 space-y-2 rounded-xl border border-border p-3">
    <h2 className="font-semibold">Page library</h2>
    <label className="block text-xs">Find by slug<input className={input} value={search} onChange={e=>{setSearch(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g,""));setOffset(0)}}/></label>
    {pages.isLoading&&<p role="status" className="text-xs">Loading pages…</p>}
    {pages.isError&&<p role="alert" className="text-xs">Page library unavailable. Check permissions or migration status.</p>}
    <div className="max-h-72 space-y-1 overflow-y-auto">{pages.data?.items.map(p=><button key={p.id} type="button" disabled={disabled} aria-pressed={p.id===current?.page.id} onClick={()=>select(p.id)} className={"flex w-full min-w-0 items-center justify-between gap-2 rounded-lg border p-2 text-left "+(p.id===current?.page.id?"border-emerald-500":"border-border")}><span className="min-w-0 break-all text-sm">{p.slug}<span className="block text-xs text-muted-foreground">{p.kind} · v{p.version}</span></span><span className="shrink-0 text-xs">{p.archived?"Archived":p.scheduled_revision?"Scheduled":p.published_revision?"Live":"Draft"}</span></button>)}</div>
    {pages.data?.items.length===0&&<p className="text-xs text-muted-foreground">No pages found.</p>}
    <div className="flex gap-2"><button type="button" className={button} disabled={offset===0||disabled} onClick={()=>setOffset(Math.max(0,offset-50))}>Previous</button><button type="button" className={button} disabled={pages.data?.nextOffset==null||disabled} onClick={()=>setOffset(pages.data!.nextOffset!)}>Next</button></div>
   </section>
   <fieldset disabled={disabled} className="min-w-0 space-y-2 rounded-xl border border-border p-3">
    <legend className="px-1 font-semibold">Create or duplicate</legend>
    <label className="block text-xs">Title<input className={input} value={newTitle} onChange={e=>setNewTitle(e.target.value)}/></label>
    <label className="block text-xs">URL slug<input className={input} value={newSlug} onChange={e=>setNewSlug(e.target.value.toLowerCase())}/></label>
    <label className="block text-xs">Page type<select className={input} value={kind} onChange={e=>setKind(e.target.value as typeof kind)}>{pageKind.options.map(k=><option key={k}>{k}</option>)}</select></label>
    <div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={!newTitle.trim()||!newSlug} onClick={()=>create(false)}>Create draft</button><button type="button" className={button} disabled={!current||dirty||!newTitle.trim()||!newSlug} onClick={()=>create(true)}>Duplicate saved page</button></div>
   </fieldset>
  </div>
  {pending&&<section role="alert" className="space-y-2 rounded-xl border border-amber-500/50 bg-amber-500/5 p-3">
   <h2 className="font-semibold">Confirm {pending.request.action}</h2>
   <p className="text-sm">Expected version {pending.request.expected}. {livePageAction(pending.request.action)?"This changes the public release or availability.":"This changes only the private working copy."}</p>
   {pending.request.publishAt&&<p className="text-sm">Scheduled for {new Date(pending.request.publishAt).toLocaleString()}</p>}
   {pending.request.targetRevision&&<p className="text-sm">Target revision {pending.request.targetRevision}</p>}
   <div className="flex flex-wrap gap-2"><button type="button" className={button+" bg-emerald-700 text-white"} disabled={busy} onClick={()=>void run(execute)}>Confirm operation</button><button type="button" className={button} disabled={busy||!!uncertain} onClick={()=>setPending(null)}>Cancel</button></div>
  </section>}
  {current&&doc&&<section className="min-w-0 space-y-4">
   <div className="space-y-3 rounded-xl border border-border p-3">
    <h2 className="break-all font-semibold">{current.page.slug} · draft r{current.page.draft_revision}</h2>
    <p className="text-xs text-muted-foreground">Version {current.page.version} · published revision {current.page.published_revision??"none"} · {dirty?"Unsaved changes":"Saved"}</p>
    {current.page.publish_at&&<p className="text-xs">Scheduled revision {current.page.scheduled_revision} · {new Date(current.page.publish_at).toLocaleString()} (effective automatically at time)</p>}
    <div className="flex flex-wrap gap-2">
     <button type="button" className={button+" bg-emerald-700 text-white"} disabled={disabled||!dirty||current.page.archived} onClick={()=>action("save")}>Save draft</button>
     <button type="button" className={button} disabled={disabled||!dirty} onClick={()=>{if(confirm("Discard unsaved changes?"))setDoc(current.document)}}>Discard edits</button>
     <button type="button" className={button} disabled={disabled} onClick={()=>select(current.page.id)}>Refresh</button>
     {canPublish&&current.page.kind!=="template"&&!current.page.archived&&<><button type="button" className={button} disabled={disabled||dirty} onClick={()=>action("publish")}>Publish saved revision</button><button type="button" className={button} disabled={disabled||dirty} onClick={()=>action("unpublish")}>Unpublish</button></>}
     {canPublish&&<button type="button" className={button} disabled={disabled||dirty} onClick={()=>action(current.page.archived?"unarchive":"archive")}>{current.page.archived?"Unarchive":"Archive"}</button>}
    </div>
    {!current.page.archived&&canPublish&&current.page.kind!=="template"&&<div className="flex flex-wrap items-end gap-2"><label className="block min-w-0 flex-1 text-xs">Schedule publication (local time)<input type="datetime-local" className={input} value={schedule} onChange={e=>setSchedule(e.target.value)}/></label><button type="button" className={button} disabled={disabled||dirty||!schedule} onClick={()=>action("schedule")}>Schedule</button></div>}
    <div className="flex flex-wrap items-end gap-2"><label className="block flex-1 text-xs">Revision history<select className={input} value={revision} onChange={e=>setRevision(Number(e.target.value))}>{current.history.map(r=><option key={r.revision} value={r.revision}>r{r.revision} · {new Date(r.created_at).toLocaleString()}</option>)}</select></label><button type="button" className={button} disabled={disabled||dirty||current.page.archived} onClick={()=>action("restore")}>Restore to draft</button>{canPublish&&current.page.kind!=="template"&&<button type="button" className={button} disabled={disabled||dirty||current.page.archived} onClick={()=>action("rollback")}>Publish historical revision</button>}</div>
    <div className="flex flex-wrap items-end gap-2"><label className="block flex-1 text-xs">Use saved template<select className={input} value={template} onChange={e=>setTemplate(e.target.value)}><option value="">Select template</option>{pages.data?.items.filter(p=>p.kind==="template"&&!p.archived&&p.id!==current.page.id).map(p=><option key={p.id} value={p.id}>{p.slug}</option>)}</select></label><button type="button" className={button} disabled={disabled||!template||current.page.archived} onClick={()=>void run(async()=>{if(!confirm("Replace the current draft layout with this template? Save is still required."))return;const source=await get({data:{id:template}});if(source.page.kind!=="template")throw new Error("Invalid template");setDoc({...doc,nodes:source.document.nodes,settings:source.document.settings});})}>Apply template copy</button></div>
    <div className="flex flex-wrap items-end gap-2"><label className="block flex-1 text-xs">Optional campaign attribution<input className={input} value={campaign} onChange={e=>setCampaign(e.target.value)}/></label><button type="button" disabled={disabled||current.page.kind==="template"} className={button} onClick={()=>void run(shareLive)}>Generate released-page share</button></div>
    {share&&<div className="flex flex-wrap gap-3 rounded-xl border border-border p-3"><img alt="QR code for the released page" src={share.qr} className="h-28 w-28 rounded-lg bg-white"/><div className="min-w-0 flex-1 space-y-2"><p className="text-xs">Published revision {share.revision}</p><a href={share.url} target="_blank" rel="noopener noreferrer" className="break-all text-sm underline">{share.url}</a><div className="flex flex-wrap gap-2"><button type="button" className={button} onClick={()=>void navigator.clipboard.writeText(share.url).then(()=>toast.success("Copied")).catch(()=>toast.error("Copy failed"))}>Copy</button><a href={share.whatsapp} target="_blank" rel="noopener noreferrer" className={button}>WhatsApp</a></div></div></div>}
   </div>
   <VisualPageEditor key={current.page.id} document={doc} onChange={setDoc} disabled={disabled||current.page.archived}/>
  </section>}
 </main>;
}
