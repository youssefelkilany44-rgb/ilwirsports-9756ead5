import { useState, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { uploadMerchantArtwork, listMerchantArtwork } from "@/lib/store/merchant-artwork.functions";
import {MediaLibrary} from "./MediaLibrary";
import { captureVideoFrame } from "@/lib/store/capture-video-frame";

type Props={label:string;value:string|null;onChange:(url:string|null)=>void;videoUrl?:string|null};
export function MerchantArtworkPicker({label,value,onChange,videoUrl}:Props){
 const upload=useServerFn(uploadMerchantArtwork);
 const list=useServerFn(listMerchantArtwork);
 const [assets,setAssets]=useState<{path:string;publicUrl:string}[]>([]);
 const [next,setNext]=useState<number|null>(0);
 const [open,setOpen]=useState(false);
 const [shared,setShared]=useState(false);
 const [licensed,setLicensed]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState<string|null>(null);
 const [seconds,setSeconds]=useState("5");
 const [localVideo,setLocalVideo]=useState<File|null>(null);
 const lock=useRef(false);
 async function run(task:()=>Promise<void>){
  if(lock.current)return;
  lock.current=true;setBusy(true);setError(null);
  try{await task()}catch(e){setError(e instanceof Error?e.message:"Artwork operation failed.");}
  finally{lock.current=false;setBusy(false)}
 }
 async function save(file:File){
  if(!licensed)throw new Error("Confirm that this artwork may be publicly shared.");
  if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>2*1024*1024)throw new Error("Use JPEG, PNG or WebP, at most 2 MB.");
  const bytes=new Uint8Array(await file.arrayBuffer());
  let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  const result=await upload({data:{base64:btoa(binary),public_artwork:true}});
  onChange(result.publicUrl);
 }
 async function load(offset:number){
  const result=await list({data:{offset}});
  setAssets(prev=>offset===0?result.items:[...prev,...result.items]);setNext(result.nextOffset);setOpen(true);
 }
 return <fieldset className="min-w-0 space-y-3 rounded-xl border border-border p-3">
  <legend className="px-1 text-sm font-semibold">{label}</legend>
  {value&&<img src={value} alt={label+" preview"} className="h-28 max-w-full rounded-lg object-contain"/>}
  <p className="break-all text-xs text-muted-foreground">{value||"No dedicated artwork selected."}</p>
  <div className="flex flex-wrap gap-2">
   <button type="button" disabled={busy} onClick={()=>void run(()=>load(0))} className="min-h-11 rounded-lg border px-3 text-sm">Browse artwork</button>
   <button type="button" disabled={busy||!value} onClick={()=>onChange(null)} className="min-h-11 rounded-lg border px-3 text-sm">Clear reference</button>
  </div>
  <button type="button" className="min-h-11 rounded-lg border px-3 text-sm" onClick={()=>setShared(v=>!v)}>{shared?"Close shared library":"Open shared library"}</button>
  {shared&&<MediaLibrary imagesOnly onSelect={a=>{onChange(a.publicUrl);setShared(false)}}/>}
  {open&&<div className="space-y-2">
   {assets.length===0&&<p className="text-xs">No uploaded artwork found.</p>}
   <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{assets.map(asset=><button key={asset.path} type="button" disabled={busy} onClick={()=>{onChange(asset.publicUrl);setOpen(false)}} className="min-w-0 rounded-lg border p-1" aria-label={"Choose "+asset.path}><img src={asset.publicUrl} alt="" loading="lazy" className="h-24 w-full object-contain"/><span className="block truncate text-xs">{asset.path.split("/").pop()}</span></button>)}</div>
   {next!==null&&<button type="button" disabled={busy} onClick={()=>void run(()=>load(next))} className="min-h-11 text-sm underline">Load more</button>}
  </div>}
  <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={licensed} onChange={e=>setLicensed(e.target.checked)}/> I have permission to publish this artwork; it contains no private or paid digital content.</label>
  <label className="block text-xs">Upload new artwork<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy||!licensed} className="mt-1 block w-full text-xs" onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void run(()=>save(f))}}/></label>
  {videoUrl!==undefined&&<div className="space-y-2 border-t pt-2">
   <label className="block text-xs">Optional local video source (MP4/WebM)<input type="file" accept="video/mp4,video/webm" disabled={busy} onChange={e=>setLocalVideo(e.target.files?.[0]??null)} className="mt-1 block w-full text-xs"/></label>
   <label className="block text-xs">Frame timestamp (seconds)<input type="number" min="0" step="0.1" value={seconds} onChange={e=>setSeconds(e.target.value)} className="mt-1 w-full rounded-lg border bg-background p-2"/></label>
   <button type="button" disabled={busy||!licensed||(!localVideo&&!videoUrl)||seconds.trim()===""} onClick={()=>void run(async()=>{const source=localVideo??videoUrl;if(!source)throw new Error("Choose a video.");await save(await captureVideoFrame(source,Number(seconds)))})} className="min-h-11 rounded-lg border px-3 text-sm">Extract and upload frame</button>
   <p className="text-xs text-muted-foreground">External video must permit cross-origin decoding. A local video can be used instead.</p>
  </div>}
  {busy&&<p role="status" className="text-xs">Processing artwork…</p>}
  {error&&<p role="alert" className="break-words text-xs text-rose-300">{error}</p>}
 </fieldset>
}
