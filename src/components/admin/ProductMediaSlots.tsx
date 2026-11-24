import {useRef,useState} from "react";
import {useServerFn} from "@tanstack/react-start";
import {useAuth} from "@/lib/auth";
import {MediaLibrary} from "./MediaLibrary";
import {productMediaSlotNames} from "@/lib/store/product-media-slots";
import {readProductMediaSlotsFn,previewProductMediaSlotFn,confirmProductMediaSlotFn} from "@/lib/store/product-media-slots.functions";
import type {MediaAsset} from "@/lib/store/media-library";
const button="min-h-11 rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-50";
export function ProductMediaSlots({productId}:{productId:string}){
 const {user,session,loading}=useAuth();
 if(loading||!user||!session||session.user.id!==user.id)return null;
 return <Scoped key={user.id+":"+productId} productId={productId}/>;
}
function Scoped({productId}:{productId:string}){
 const read=useServerFn(readProductMediaSlotsFn),preview=useServerFn(previewProductMediaSlotFn),confirm=useServerFn(confirmProductMediaSlotFn);
 const [state,setState]=useState<Awaited<ReturnType<typeof readProductMediaSlotsFn>>|null>(null);
 const [proposal,setProposal]=useState<Awaited<ReturnType<typeof previewProductMediaSlotFn>>|null>(null);
 const [slot,setSlot]=useState<string>("social"),[gallery,setGallery]=useState(""),[asset,setAsset]=useState<MediaAsset|null>(null),[library,setLibrary]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
 const lock=useRef(false);
 async function run(fn:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setError("");setMessage("");try{await fn()}catch{setError("Media slot unavailable or changed. Reload saved slots and preview again.")}finally{lock.current=false;setBusy(false)}}
 const current=state?.slots.find(s=>s.slot_key===slot);
 async function propose(clear:boolean){if(!state)return;setProposal(null);setProposal(await preview({data:{productId,slot,expected:current?.version??0,requestId:crypto.randomUUID(),assetId:clear?null:asset?.id??null,galleryImageId:clear?null:gallery||null}}))}
 return <details className="space-y-3 rounded-xl border border-border p-3">
  <summary className="font-semibold text-sm cursor-pointer">Independent artwork slots</summary>
  <p className="text-xs text-muted-foreground">Use approved library artwork or an existing product gallery image. Grid thumbnail, gallery order and playback poster remain separate. Clearing a slot restores its fallback.</p>
  <button className={button} disabled={busy} onClick={()=>void run(async()=>{setProposal(null);setState(await read({data:{productId}}))})}>Load saved slots</button>
  {state&&<div className="space-y-3 text-sm">
   <label className="block">Artwork placement<select className="mt-1 w-full min-h-11 rounded-lg border bg-background p-2" value={slot} disabled={busy} onChange={e=>{setSlot(e.target.value);setProposal(null)}}>{productMediaSlotNames.map(s=><option key={s} value={s}>{s.replaceAll("_"," ")}</option>)}{state.variants.map(v=><option key={v.id} value={"variant:"+v.id}>Variant: {[v.size,v.color,v.sku].filter(Boolean).join(" / ")||v.id}</option>)}</select></label>
   <p>Saved revision: {current?.version??0}. {current?.asset_id||current?.gallery_image_id?"Assigned":"Using fallback"}.</p>
   <label className="block">Existing gallery image<select className="mt-1 w-full min-h-11 rounded-lg border bg-background p-2" value={gallery} disabled={busy} onChange={e=>{setGallery(e.target.value);setAsset(null);setProposal(null)}}><option value="">Choose an image</option>{state.gallery.map((g,i)=><option key={g.id} value={g.id}>{g.alt||"Gallery image "+(i+1)}</option>)}</select></label>
   <button className={button} disabled={busy} onClick={()=>setLibrary(v=>!v)}>{library?"Close library":"Choose verified library image"}</button>
   {library&&<MediaLibrary imagesOnly onSelect={a=>{setAsset(a);setGallery("");setProposal(null);setLibrary(false)}}/>}
   {asset&&<div className="flex items-center gap-2"><img className="w-16 h-16 rounded object-contain" src={asset.publicUrl} alt={asset.alt||asset.name}/><span className="break-all">{asset.name}</span></div>}
   <div className="flex flex-wrap gap-2"><button className={button} disabled={busy||(!asset&&!gallery)} onClick={()=>void run(()=>propose(false))}>Preview assignment</button><button className={button} disabled={busy||!current||(!current.asset_id&&!current.gallery_image_id)} onClick={()=>void run(()=>propose(true))}>Preview clear</button></div>
   {proposal&&<div className="space-y-2 rounded-lg border p-3"><p>Confirm {proposal.request.slot}: {proposal.source?"assign approved artwork":"restore fallback"}</p>{proposal.source&&<img src={proposal.source.url} alt={proposal.source.alt??"Proposed artwork"} className="max-h-48 max-w-full object-contain"/>}<div className="flex flex-wrap gap-2"><button className={button} disabled={busy} onClick={()=>void run(async()=>{const r=await confirm({data:{request:proposal.request,token:proposal.token}});setState(r.state);setProposal(null);setMessage("Saved and read back. Receipt: "+proposal.request.requestId)})}>Apply slot change</button><button className={button} disabled={busy} onClick={()=>setProposal(null)}>Cancel</button></div></div>}
  </div>}
  {busy&&<p role="status">Working…</p>}{message&&<p role="status" className="break-all text-xs">{message}</p>}{error&&<p role="alert" className="text-xs text-rose-400">{error}</p>}
 </details>;
}
