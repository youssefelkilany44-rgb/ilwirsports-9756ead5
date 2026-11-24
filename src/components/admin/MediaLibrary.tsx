import {useEffect,useRef,useState} from "react";
import {useServerFn} from "@tanstack/react-start";
import {createMediaUploadFn,finalizeMediaUploadFn,mediaUploadStatusFn,cancelMediaUploadFn,listMediaAssetsFn,editMediaAssetFn,getMediaUsageFn} from "@/lib/store/media-library.functions";
import {mediaMimes,MEDIA_MAX,type MediaAsset,type MediaMime} from "@/lib/store/media-library";
const button="min-h-11 rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-50";
const field="min-h-11 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";
function signedPut(url:string,file:File,onProgress:(p:number)=>void,ref:{current:XMLHttpRequest|null}){
 return new Promise<void>((resolve,reject)=>{
  const xhr=new XMLHttpRequest();ref.current=xhr;
  xhr.open("PUT",url);xhr.timeout=180000;xhr.setRequestHeader("x-upsert","false");
  xhr.upload.onprogress=e=>{if(e.lengthComputable)onProgress(Math.round(e.loaded/e.total*100))};
  xhr.onload=()=>{ref.current=null;xhr.status>=200&&xhr.status<300?resolve():reject(new Error("Staging upload failed ("+xhr.status+")."))};
  xhr.onerror=xhr.ontimeout=xhr.onabort=()=>{ref.current=null;reject(new Error("Upload interrupted."))};
  const form=new FormData();form.append("cacheControl","0");form.append("",file);xhr.send(form);
 });
}
export function MediaLibrary({onSelect,imagesOnly=false}:{onSelect?:(asset:MediaAsset)=>void;imagesOnly?:boolean}){
 const list=useServerFn(listMediaAssetsFn),create=useServerFn(createMediaUploadFn),finalize=useServerFn(finalizeMediaUploadFn),status=useServerFn(mediaUploadStatusFn),cancel=useServerFn(cancelMediaUploadFn),edit=useServerFn(editMediaAssetFn);
 const inspectUsage=useServerFn(getMediaUsageFn);
 const [usage,setUsage]=useState<Awaited<ReturnType<typeof getMediaUsageFn>>|null>(null);
 const [rows,setRows]=useState<MediaAsset[]>([]),[search,setSearch]=useState(""),[folder,setFolder]=useState(""),[mime,setMime]=useState<MediaMime|"">(""),[next,setNext]=useState<number|null>(0),[selected,setSelected]=useState<MediaAsset|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[licensed,setLicensed]=useState(false),[progress,setProgress]=useState(0),[job,setJob]=useState<string|null>(null),[phase,setPhase]=useState(""),[uploadFolder,setUploadFolder]=useState("");
 const xhr=useRef<XMLHttpRequest|null>(null);const lock=useRef(false);
 async function run(fn:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setError("");try{await fn()}catch(e){setError(e instanceof Error?e.message:"Media operation failed.")}finally{lock.current=false;setBusy(false)}}
 async function load(offset=0){
  const result=await list({data:{search,offset,...(folder?{folder}:{}),...(mime?{mime}:{})}});
  setRows(prev=>offset?[...prev,...result.items]:result.items);setNext(result.nextOffset);
 }
 useEffect(()=>{void run(()=>load());return()=>xhr.current?.abort()},[]);
 async function finish(id:string){setPhase("Verifying bytes and checksum");const result=await finalize({data:{id}});setSelected(result.asset);setPhase("Ready");setJob(null);await load()}
 async function upload(file:File){
  if(!licensed)throw new Error("Confirm public rights first.");
  if(!mediaMimes.includes(file.type as MediaMime)||file.size>MEDIA_MAX)throw new Error("Unsupported format or file exceeds 20 MB.");
  setProgress(0);setPhase("Preparing private staging");
  const result=await create({data:{requestId:crypto.randomUUID(),name:file.name,folder:uploadFolder,mime:file.type as MediaMime,bytes:file.size,publicLicensed:true}});
  setJob(result.id);setPhase("Uploading to private staging");
  await signedPut(result.signedUrl,file,setProgress,xhr);
  await finish(result.id);
 }
 useEffect(()=>setUsage(null),[selected?.id]);
 const visible=imagesOnly?rows.filter(a=>a.mime.startsWith("image/")):rows;
 return <section className="min-w-0 space-y-4 rounded-xl border border-border p-3">
  <h2 className="text-lg font-semibold">Media library</h2>
  <p className="text-xs text-muted-foreground">Public, licensed storefront assets only. Paid downloads remain in private product storage.</p>
  <div className="grid gap-2 sm:grid-cols-3"><label className="text-sm">Search<input className={field} value={search} onChange={e=>setSearch(e.target.value)}/></label><label className="text-sm">Folder filter<input className={field} value={folder} onChange={e=>setFolder(e.target.value)} placeholder="campaigns/winter"/></label><label className="text-sm">Format<select className={field} value={mime} onChange={e=>setMime(e.target.value as MediaMime|"")}><option value="">All</option>{mediaMimes.filter(m=>!imagesOnly||m.startsWith("image/")).map(m=><option key={m}>{m}</option>)}</select></label></div>
  <button className={button} type="button" disabled={busy} onClick={()=>void run(()=>load())}>Apply filters</button>
  <div className="space-y-2 rounded-lg border p-3">
   <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={licensed} onChange={e=>setLicensed(e.target.checked)}/> I own or have permission to publish this file, and it contains no private or paid originals.</label>
   <label className="text-sm">Upload folder<input className={field} value={uploadFolder} onChange={e=>setUploadFolder(e.target.value)}/></label>
   <label className="block text-sm">Choose file (up to 20 MB)<input type="file" className="block w-full" accept={mediaMimes.filter(m=>!imagesOnly||m.startsWith("image/")).join(",")} disabled={busy||!licensed} onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)void run(()=>upload(file))}}/></label>
   {phase&&<div role="status" className="text-sm">{phase}{busy&&<progress className="block w-full" value={progress} max={100}/>}</div>}
   {busy&&<button className={button} type="button" onClick={()=>xhr.current?.abort()}>Stop transfer</button>}
   {job&&<div className="flex flex-wrap gap-2"><button className={button} type="button" disabled={busy} onClick={()=>void run(async()=>{const result=await status({data:{id:job}});setPhase(result.state+(result.failure?": "+result.failure:""));if(result.asset){setSelected(result.asset);setJob(null);await load()}})}>Check status</button><button className={button} type="button" disabled={busy} onClick={()=>void run(()=>finish(job))}>Retry verification</button><button className={button} type="button" disabled={busy} onClick={()=>void run(async()=>{await cancel({data:{id:job}});setJob(null);setPhase("Cancelled")})}>Cancel upload</button></div>}
  </div>
  {error&&<p role="alert" className="break-words text-sm text-rose-300">{error}</p>}
  {!visible.length&&<p className="text-sm text-muted-foreground">No matching media.</p>}
  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{visible.map(a=><button type="button" className="min-w-0 rounded-lg border p-2 text-left" key={a.id} onClick={()=>setSelected(a)}>{a.mime.startsWith("image/")?<img src={a.publicUrl} alt={a.alt||a.name} loading="lazy" className="h-24 w-full rounded object-contain"/>:<span className="flex h-24 items-center justify-center text-xs">{a.mime}</span>}<span className="block break-all text-xs">{a.name}</span></button>)}</div>
  {next!==null&&<button className={button} type="button" disabled={busy} onClick={()=>void run(()=>load(next))}>Load more</button>}
  {selected&&<fieldset className="space-y-2 rounded-xl border p-3"><legend>File details</legend>
   {selected.mime.startsWith("image/")?<img className="max-h-56 max-w-full rounded" src={selected.publicUrl} alt={selected.alt||selected.name}/>:selected.mime.startsWith("video/")?<video controls playsInline preload="metadata" src={selected.publicUrl} className="max-h-56 w-full" aria-label={selected.name}/>:<a href={selected.publicUrl} target="_blank" rel="noopener noreferrer">Open public document</a>}
   <p className="break-all text-xs">{selected.mime} · {selected.bytes.toLocaleString()} bytes · SHA-256 {selected.sha256}</p>
   <label className="block text-sm">Name<input className={field} value={selected.name} onChange={e=>setSelected({...selected,name:e.target.value})}/></label><label className="block text-sm">Folder<input className={field} value={selected.folder} onChange={e=>setSelected({...selected,folder:e.target.value})}/></label><label className="block text-sm">Alternative text<input className={field} value={selected.alt} onChange={e=>setSelected({...selected,alt:e.target.value})}/></label>
   <div className="grid grid-cols-2 gap-2">{(["focal_x","focal_y"] as const).map(key=><label key={key} className="text-sm">{key==="focal_x"?"Horizontal focal point":"Vertical focal point"}<input className="w-full" type="range" min="0" max="1" step=".01" value={selected[key]} onChange={e=>setSelected({...selected,[key]:Number(e.target.value)})}/></label>)}</div>
   <div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={busy} onClick={()=>void run(async()=>{const a=await edit({data:{id:selected.id,expected:selected.version,name:selected.name,folder:selected.folder,alt:selected.alt,focalX:selected.focal_x,focalY:selected.focal_y,archived:false}});setSelected(a);await load()})}>Save details</button>
   {onSelect&&(!imagesOnly||selected.mime.startsWith("image/"))&&<button className={button} type="button" onClick={()=>onSelect(selected)}>Use selected file</button>}
   <button type="button" className={button} disabled={busy} onClick={()=>void run(async()=>{await edit({data:{id:selected.id,expected:selected.version,name:selected.name,folder:selected.folder,alt:selected.alt,focalX:selected.focal_x,focalY:selected.focal_y,archived:true}});setSelected(null);await load()})}>Archive from library</button></div>
   <button type="button" className={button} disabled={busy} onClick={()=>void run(async()=>setUsage(await inspectUsage({data:{id:selected.id}})))}>Inspect asset usages</button>
   {usage&&usage.assetId===selected.id&&<div role="status" className="min-w-0 space-y-1 rounded-lg border p-2 text-xs"><p>{usage.matchedCount} known references. {usage.note}</p>{usage.incompleteSources.length>0&&<p>Incomplete sources: {usage.incompleteSources.join(", ")}</p>}<ul className="max-h-48 overflow-auto">{usage.usage.map((u,i)=><li className="break-all" key={i}>{u.surface} · {u.recordId} · {u.field}</li>)}</ul></div>}
   <p className="text-xs text-muted-foreground">Archiving hides this file from selection without deleting it or changing existing references. Physical deletion is blocked until historical usage is indexed.</p>
  </fieldset>}
 </section>
}
