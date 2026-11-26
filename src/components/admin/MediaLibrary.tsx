import {mediaSignedPut,mediaSignedPutUrl} from "@/lib/store/media-upload-client";
import {useAuth} from "@/lib/auth";
import {isRasterMime} from "@/lib/store/media-raster";
import {useEffect,useRef,useState} from "react";
import {captureVideoFrame} from "@/lib/store/capture-video-frame";
import {useServerFn} from "@tanstack/react-start";
import {verifyMediaAssetFn,createMediaUploadFn,finalizeMediaUploadFn,mediaUploadStatusFn,cancelMediaUploadFn,listMediaAssetsFn,editMediaAssetFn,getMediaUsageFn,listMediaJobsFn,createMediaDerivativeFn,importMediaArtworkFn,getMediaLineageFn,backfillMediaReferenceSourceFn} from "@/lib/store/media-library.functions";
import {publicUploadMimes,MEDIA_MAX,type MediaAsset,type MediaMime} from "@/lib/store/media-library";
const button="min-h-11 rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-50";
const field="min-h-11 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";
type LibraryProps={onSelect?:(asset:MediaAsset)=>void;imagesOnly?:boolean;videoUrl?:string|null};
export function MediaLibrary(props:LibraryProps){
 const {user,session,loading}=useAuth();
 if(loading||!user||!session||session.user.id!==user.id)return <p role="status" className="text-sm text-muted-foreground">Sign in to manage media.</p>;
 return <ScopedMediaLibrary key={user.id} {...props} actor={user.id} accessToken={session.access_token}/>;
}
function ScopedMediaLibrary({onSelect,imagesOnly=false,videoUrl,actor,accessToken}:LibraryProps&{actor:string;accessToken:string}){
 const verify=useServerFn(verifyMediaAssetFn),list=useServerFn(listMediaAssetsFn),create=useServerFn(createMediaUploadFn),finalize=useServerFn(finalizeMediaUploadFn),status=useServerFn(mediaUploadStatusFn),cancel=useServerFn(cancelMediaUploadFn),edit=useServerFn(editMediaAssetFn);
 const inspectUsage=useServerFn(getMediaUsageFn),listJobs=useServerFn(listMediaJobsFn),derive=useServerFn(createMediaDerivativeFn),importArtwork=useServerFn(importMediaArtworkFn),getLineage=useServerFn(getMediaLineageFn),backfill=useServerFn(backfillMediaReferenceSourceFn);
 const [sourceUrl,setSourceUrl]=useState("");
 const [jobs,setJobs]=useState<Awaited<ReturnType<typeof listMediaJobsFn>>["items"]>([]),[jobNext,setJobNext]=useState<number|null>(0),[showArchived,setShowArchived]=useState(false);
 const [width,setWidth]=useState(1200),[height,setHeight]=useState(630),[mode,setMode]=useState<"contain"|"crop">("contain");
 const [lineage,setLineage]=useState<Awaited<ReturnType<typeof getMediaLineageFn>>|null>(null);
 const backfillRequest=useRef<{source:string;requestId:string}|null>(null);
 const [usage,setUsage]=useState<Awaited<ReturnType<typeof getMediaUsageFn>>|null>(null);
 const [rows,setRows]=useState<MediaAsset[]>([]),[search,setSearch]=useState(""),[folder,setFolder]=useState(""),[mime,setMime]=useState<MediaMime|"">(""),[next,setNext]=useState<number|null>(0),[selected,setSelected]=useState<MediaAsset|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[licensed,setLicensed]=useState(false),[job,setJob]=useState<string|null>(null),[phase,setPhase]=useState(""),[uploadFolder,setUploadFolder]=useState("");
 const lock=useRef(false),transfer=useRef<XMLHttpRequest|null>(null);
 const [progress,setProgress]=useState<number|null>(null);
 const [frameSeconds,setFrameSeconds]=useState("5"),[localFrameVideo,setLocalFrameVideo]=useState<File|null>(null);
 async function run(fn:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setError("");try{await fn()}catch(e){setError("Media operation unavailable. Check the original job or refresh the verified asset before retrying.")}finally{lock.current=false;setBusy(false);setProgress(null)}}
 async function load(offset=0,archived=showArchived){
  const result=await list({data:{search,offset,archived,...(folder?{folder}:{}),...(mime?{mime}:{})}});
  setRows(prev=>offset?[...prev,...result.items]:result.items);setNext(result.nextOffset);
 }
 async function loadJobs(offset=0){const result=await listJobs({data:{offset}});setJobs(prev=>offset?[...prev,...result.items]:result.items);setJobNext(result.nextOffset)}
 useEffect(()=>{void run(async()=>{await load();await loadJobs()});return()=>transfer.current?.abort()},[]);
 async function finish(id:string){setPhase("Verifying bytes and checksum");const result=await finalize({data:{id}});if(!imagesOnly||result.asset.mime.startsWith("image/"))setSelected(result.asset);setPhase("Ready");setJob(null);await load();await loadJobs()}
 async function upload(file:File){
  if(!licensed)throw new Error("Confirm public rights first.");
  if(!publicUploadMimes.some(m=>m===file.type)||file.size>MEDIA_MAX)throw new Error("Unsupported format or file exceeds 20 MB.");
  setPhase("Preparing private staging");
  const requestId=crypto.randomUUID();setJob(requestId);
  const result=await create({data:{requestId,name:file.name,folder:uploadFolder,mime:file.type as MediaMime,bytes:file.size,publicLicensed:true}});
  setJob(result.id);setPhase("Uploading to private staging");
  const base=import.meta.env.VITE_SUPABASE_URL,apiKey=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if(!accessToken||!base||!apiKey)throw new Error("Sign in again to resume the upload.");
  const url=mediaSignedPutUrl(base,result.path,result.token,actor);
  setProgress(0);
  await mediaSignedPut({url,file,apiKey,accessToken,onProgress:setProgress,transfer});
  setProgress(null);
  await finish(result.id);
 }
 useEffect(()=>{setUsage(null);setLineage(null)},[selected?.id]);
 const visible=imagesOnly?rows.filter(a=>a.mime.startsWith("image/")):rows;
 return <section className="min-w-0 space-y-4 rounded-xl border border-border p-3">
  <h2 className="text-lg font-semibold">Media library</h2>
  <p className="text-xs text-muted-foreground">Public, licensed storefront assets only. Paid downloads remain in private product storage. Public PDFs are held until document scanning is available. Video: finalized H.264 MP4 or VP8/VP9/AV1 WebM; mono/stereo compatible audio; container and encoded packets verified before publication.</p>
  <div className="grid gap-2 sm:grid-cols-3"><label className="text-sm">Search<input className={field} value={search} onChange={e=>setSearch(e.target.value)}/></label><label className="text-sm">Folder filter<input className={field} value={folder} onChange={e=>setFolder(e.target.value)} placeholder="campaigns/winter"/></label><label className="text-sm">Format<select className={field} value={mime} onChange={e=>setMime(e.target.value as MediaMime|"")}><option value="">All</option>{publicUploadMimes.filter(m=>!imagesOnly||m.startsWith("image/")).map(m=><option key={m}>{m}</option>)}</select></label></div>
  <button className={button} type="button" disabled={busy} onClick={()=>void run(()=>load())}>Apply filters</button>
  <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={busy} checked={showArchived} onChange={e=>{const v=e.target.checked;setShowArchived(v);setSelected(null);void run(()=>load(0,v))}}/> Show archived assets</label>
  <div className="space-y-2 rounded-lg border p-3">
   <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={licensed} onChange={e=>setLicensed(e.target.checked)}/> I own or have permission to publish this file, and it contains no private or paid originals.</label>
   <label className="text-sm">Upload folder<input className={field} value={uploadFolder} onChange={e=>setUploadFolder(e.target.value)}/></label>
   <label className="block text-sm">Choose file (images up to 8 MB / 4 MP; GIF up to 4 MB; video up to 20 MB, 180 seconds, 1080p-equivalent)<input type="file" className="block w-full" accept={publicUploadMimes.filter(m=>!imagesOnly||m.startsWith("image/")).join(",")} disabled={busy||!licensed} onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)void run(()=>upload(file))}}/></label>
   {videoUrl!==undefined&&imagesOnly&&<div className="space-y-2 rounded-lg border p-3">
    <p className="text-sm font-semibold">Capture a video frame as artwork</p>
    <label className="block text-sm">Optional local MP4/WebM<input type="file" accept="video/mp4,video/webm" disabled={busy} onChange={e=>setLocalFrameVideo(e.target.files?.[0]??null)}/></label>
    <label className="block text-sm">Frame timestamp (seconds)<input className={field} type="number" min="0" step="0.1" value={frameSeconds} onChange={e=>setFrameSeconds(e.target.value)}/></label>
    <button type="button" className={button} disabled={busy||!licensed||(!localFrameVideo&&!videoUrl)||!frameSeconds.trim()} onClick={()=>void run(async()=>{const source=localFrameVideo??videoUrl;if(!source)throw Error("Choose a video.");await upload(await captureVideoFrame(source,Number(frameSeconds)))})}>Capture and verify frame</button>
    <p className="text-xs text-muted-foreground">A remote source must permit cross-origin decoding. Captured images use the same private staging and byte verification as other uploads.</p>
   </div>}
   <label className="block text-sm">Import existing ILWIR artwork URL<input className={field} type="url" value={sourceUrl} onChange={e=>setSourceUrl(e.target.value)} placeholder="https://ilwirsports.app/store/..." /></label>
   <p className="text-xs text-muted-foreground">Direct public JPEG, PNG or WebP only, from ILWIR store or configured public artwork storage. No signed or arbitrary external URLs.</p>
   <button className={button} type="button" disabled={busy||!licensed||!sourceUrl.trim()} onClick={()=>void run(async()=>{setPhase("Importing and verifying artwork");const result=await importArtwork({data:{url:sourceUrl,folder:uploadFolder||"imports",publicLicensed:true}});setSelected(result.asset);setPhase("Verified import");setSourceUrl("");await load();await loadJobs()})}>Import artwork</button>
   {phase&&<div role="status" className="text-sm">{phase}{busy&&<progress aria-label="Media operation in progress" className="block w-full" value={progress??undefined} max={100}/>}</div>}

   {busy&&progress!==null&&<button className={button} type="button" onClick={()=>transfer.current?.abort()}>Stop transfer</button>}
   {job&&<div className="flex flex-wrap gap-2"><button className={button} type="button" disabled={busy} onClick={()=>void run(async()=>{const result=await status({data:{id:job}});setPhase(result.state+(result.failure?": "+result.failure:""));if(result.asset){if(!imagesOnly||result.asset.mime.startsWith("image/"))setSelected(result.asset);setJob(null);await load()}})}>Check status</button><button className={button} type="button" disabled={busy} onClick={()=>void run(()=>finish(job))}>Retry verification</button><button className={button} type="button" disabled={busy} onClick={()=>void run(async()=>{await cancel({data:{id:job}});setJob(null);setPhase("Cancelled");await loadJobs()})}>Cancel upload</button></div>}
  </div>
  <details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-semibold">My upload, import and derivative jobs</summary>
   <button type="button" className={button} disabled={busy} onClick={()=>void run(()=>loadJobs())}>Refresh jobs</button>
   <ul className="space-y-2">{jobs.map(j=><li key={j.id} className="min-w-0 rounded border p-2 text-xs"><p className="break-all font-medium">{j.name}</p><p>{j.origin_kind} · {j.state} · {j.attempts}/3 attempts</p>{j.failure&&<p role="status">{j.failure}</p>}<button type="button" className={button} disabled={busy} onClick={()=>void run(async()=>{const r=await status({data:{id:j.id}});setPhase(r.state);setJob(r.state==="ready"||r.state==="cancelled"?null:j.id);if(r.asset&&(!imagesOnly||r.asset.mime.startsWith("image/")))setSelected(r.asset)})}>Inspect job</button></li>)}</ul>
   {jobNext!==null&&<button type="button" className={button} disabled={busy} onClick={()=>void run(()=>loadJobs(jobNext))}>More jobs</button>}
  </details>
  {error&&<p role="alert" className="break-words text-sm text-rose-300">{error}</p>}
  {!visible.length&&<p className="text-sm text-muted-foreground">No matching media.</p>}
  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{visible.map(a=><button type="button" className="min-w-0 rounded-lg border p-2 text-left" key={a.id} onClick={()=>setSelected(a)}>{a.mime.startsWith("image/")?<img src={a.publicUrl} alt={a.alt||a.name} loading="lazy" className="h-24 w-full rounded object-contain"/>:<span className="flex h-24 items-center justify-center text-xs">{a.mime}</span>}<span className="block break-all text-xs">{a.name}</span></button>)}</div>
  {next!==null&&<button className={button} type="button" disabled={busy} onClick={()=>void run(()=>load(next))}>Load more</button>}
  {selected&&<fieldset className="space-y-2 rounded-xl border p-3"><legend>File details</legend>
   {selected.mime.startsWith("image/")?<img className="max-h-56 max-w-full rounded" src={selected.publicUrl} alt={selected.alt||selected.name}/>:selected.mime.startsWith("video/")?<video controls playsInline preload="metadata" src={selected.publicUrl} className="max-h-56 w-full" aria-label={selected.name}/>:<a href={selected.publicUrl} target="_blank" rel="noopener noreferrer">Open public document</a>}
   <p className="break-all text-xs">{selected.mime} · {selected.bytes.toLocaleString()} bytes · SHA-256 {selected.sha256}</p>
   <label className="block text-sm">Name<input className={field} value={selected.name} onChange={e=>setSelected({...selected,name:e.target.value})}/></label><label className="block text-sm">Folder<input className={field} value={selected.folder} onChange={e=>setSelected({...selected,folder:e.target.value})}/></label><label className="block text-sm">Alternative text<input className={field} value={selected.alt} onChange={e=>setSelected({...selected,alt:e.target.value})}/></label>
   <div className="grid grid-cols-2 gap-2">{(["focal_x","focal_y"] as const).map(key=><label key={key} className="text-sm">{key==="focal_x"?"Horizontal focal point":"Vertical focal point"}<input className="w-full" type="range" min="0" max="1" step=".01" value={selected[key]} onChange={e=>setSelected({...selected,[key]:Number(e.target.value)})}/></label>)}</div>
   <div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={busy} onClick={()=>void run(async()=>{const a=await edit({data:{id:selected.id,expected:selected.version,name:selected.name,folder:selected.folder,alt:selected.alt,focalX:selected.focal_x,focalY:selected.focal_y,archived:selected.archived}});setSelected(a);await load()})}>Save details</button>
   {onSelect&&!selected.archived&&(!imagesOnly||selected.mime.startsWith("image/"))&&<button className={button} type="button" disabled={busy} onClick={()=>void run(async()=>{const verified=await verify({data:{id:selected.id}});onSelect(verified)})}>Use selected file</button>}
   <button type="button" className={button} disabled={busy} onClick={()=>void run(async()=>{await edit({data:{id:selected.id,expected:selected.version,name:selected.name,folder:selected.folder,alt:selected.alt,focalX:selected.focal_x,focalY:selected.focal_y,archived:!selected.archived}});setSelected(null);await load()})}>{selected.archived?"Restore to library":"Archive from library"}</button></div>
   {!selected.archived&&isRasterMime(selected.mime)&&<div className="space-y-2 rounded-lg border p-3">
    <h3 className="font-semibold text-sm">Create optimized copy</h3><p className="text-xs text-muted-foreground">Creates a new WebP from this approved asset, using the focal point. Never changes the original or its references; never upscales.</p>
    <div className="grid grid-cols-2 gap-2"><label className="text-sm">Max width<input type="number" min={32} max={2048} className={field} value={width} onChange={e=>setWidth(Number(e.target.value))}/></label><label className="text-sm">Max height<input type="number" min={32} max={2048} className={field} value={height} onChange={e=>setHeight(Number(e.target.value))}/></label></div>
    <label className="block text-sm">Fit<select className={field} value={mode} onChange={e=>setMode(e.target.value as "contain"|"crop")}><option value="contain">Preserve full image</option><option value="crop">Crop to target aspect ratio</option></select></label>
    <button type="button" className={button} disabled={busy} onClick={()=>void run(async()=>{const result=await derive({data:{id:selected.id,width,height,mode,focalX:selected.focal_x,focalY:selected.focal_y}});setSelected(result.asset);setPhase("Verified copy: "+result.width+" × "+result.height);await load();await loadJobs()})}>Save optimized copy</button>
   </div>}
   <button type="button" className={button} disabled={busy} onClick={()=>void run(async()=>setLineage(await getLineage({data:{id:selected.id}})))}>Inspect source and processing receipts</button>
   {lineage&&lineage.assetId===selected.id&&<div className="space-y-2 rounded-lg border p-2 text-xs"><p>Immutable source receipts ({lineage.receipts.length}{lineage.truncated?"+":""})</p>{!lineage.receipts.length&&<p>No recorded source receipt.</p>}
    <ul className="max-h-56 space-y-2 overflow-auto">{lineage.receipts.map(r=><li key={r.jobId} className="break-all border-b pb-2"><p>{r.origin_kind==="legacy"?"Legacy source not established":r.origin_kind} · {new Date(r.createdAt).toLocaleString()}</p>{r.origin_url&&<p>Imported from: {r.origin_url}</p>}{r.origin_source_id&&<p>Source asset ID: {r.origin_source_id}</p>}{r.output_width&&<p>Verified output: {r.output_width} × {r.output_height}</p>}<p>Receipt: {r.jobId}</p></li>)}</ul>
   </div>}
   <button type="button" className={button} disabled={busy} onClick={()=>void run(async()=>setUsage(await inspectUsage({data:{id:selected.id}})))}>Inspect asset usages</button>
   {usage&&usage.assetId===selected.id&&<div role="status" className="min-w-0 space-y-1 rounded-lg border p-2 text-xs"><p>{usage.matchedCount} known references. {usage.note}</p>{usage.incompleteSources.length>0&&<p>Incomplete sources: {usage.incompleteSources.join(", ")}</p>}{usage.indexAvailable&&<details className="rounded border p-2"><summary>Known-source index coverage</summary><ul className="space-y-2">{usage.coverage.map(c=><li key={c.source} className="break-words border-b pb-1"><p>{c.source}: {c.backfilled?"Backfilled":"Pending"}; {c.scanned} scanned; {c.gapCount} oversized gaps</p>{usage.canBackfill&&!c.backfilled&&<button type="button" className={button} disabled={busy} onClick={()=>void run(async()=>{
    const request=backfillRequest.current?.source===c.source?backfillRequest.current:{source:c.source,requestId:crypto.randomUUID()};
    backfillRequest.current=request;
    await backfill({data:{source:c.source,requestId:request.requestId,limit:25}});
    backfillRequest.current=null;
    setUsage(await inspectUsage({data:{id:selected.id}}));
   })}>Index next 25 records</button>}</li>)}</ul></details>}<ul className="max-h-48 overflow-auto">{usage.usage.map((u,i)=><li className="break-all" key={i}>{u.surface} · {u.recordId} · {u.field}</li>)}</ul></div>}
   <p className="text-xs text-muted-foreground">Archiving hides this file from selection without deleting it or changing existing references. Physical deletion remains blocked even when all known sources are indexed; external references and future writers may be unknown.</p>
  </fieldset>}
 </section>
}
