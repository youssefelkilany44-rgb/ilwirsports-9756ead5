import {useState,useRef} from "react";
import {useServerFn} from "@tanstack/react-start";
import {useAuth} from "@/lib/auth";
import {MediaLibrary} from "./MediaLibrary";
import {readArticleArtworkPolicyFn,previewArticleArtworkPolicyFn,confirmArticleArtworkPolicyFn} from "@/lib/store/article-artwork-policy.functions";
import type {MediaAsset} from "@/lib/store/media-library";
const button="min-h-11 rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-50";
type Props={id:string;onApplied:(hero:string|null)=>void};
export function ArticleArtworkPolicy(props:Props){
 const {user,session,loading}=useAuth();
 if(loading||!user||!session||session.user.id!==user.id)return null;
 return <ScopedArtworkPolicy key={user.id+":"+props.id} {...props}/>;
}
function ScopedArtworkPolicy({id,onApplied}:Props){
 const read=useServerFn(readArticleArtworkPolicyFn),preview=useServerFn(previewArticleArtworkPolicyFn),confirm=useServerFn(confirmArticleArtworkPolicyFn);
 const [state,setState]=useState<Awaited<ReturnType<typeof readArticleArtworkPolicyFn>>|null>(null);
 const [proposal,setProposal]=useState<Awaited<ReturnType<typeof previewArticleArtworkPolicyFn>>|null>(null);
 const [selected,setSelected]=useState<MediaAsset|null>(null),[library,setLibrary]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState("");
 const lock=useRef(false);
 async function run(fn:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setError("");setMessage("");try{await fn()}catch{setError("Artwork operation refused or unavailable. Refresh the saved policy and preview again.")}finally{lock.current=false;setBusy(false)}}
 return <details className="space-y-3 rounded-xl border border-border p-3">
  <summary className="cursor-pointer font-semibold text-sm">Product artwork inheritance &amp; editorial override</summary>
  <p className="text-xs text-muted-foreground">Changes only saved hero artwork and its policy. Does not save unsaved article copy, author, status or publication. Save other edits separately.</p>
  <button type="button" className={button} disabled={busy} onClick={()=>void run(async()=>{setProposal(null);setState(await read({data:{id}}))})}>Read saved policy</button>
  {state&&<div className="space-y-2 text-sm">
   <p>Current: <strong>{state.mode}</strong></p>
   {state.displayHero&&<img src={state.displayHero} className="max-h-44 max-w-full rounded-lg object-contain" alt={state.source?.alt??"Current article artwork"}/>}
   {state.source?<div className="space-y-1 break-all rounded-lg border p-2 text-xs"><p>Approved product thumbnail ({state.source.slot})</p><p>Product ID: {state.source.productId}</p><p>Gallery image ID: {state.source.galleryImageId??"Not a gallery image"}</p><p>Library asset ID: {state.source.assetId??"Legacy/unregistered artwork"}</p><p>Source revision: {state.source.revision}</p></div>:<p className="text-xs">No eligible linked public product artwork.</p>}
   {state.manualLock&&<p role="status" className="text-xs">Manual article protection is enabled; inheritance cannot be activated.</p>}
   <div className="flex flex-wrap gap-2">
    <button type="button" className={button} disabled={busy||state.manualLock||!state.source} onClick={()=>void run(async()=>{setProposal(null);setProposal(await preview({data:{id,expected:state.version,mode:"inherit_product_thumbnail"}}))})}>Preview inheritance</button>
    <button type="button" className={button} disabled={busy||(!state.storedHero&&!selected)} onClick={()=>void run(async()=>{setProposal(null);setProposal(await preview({data:{id,expected:state.version,mode:"editorial_override",...(selected?{assetId:selected.id}:{})}}))})}>Preview editorial override</button>
    <button type="button" className={button} disabled={busy} onClick={()=>{setProposal(null);setLibrary(v=>!v)}}>{library?"Close media library":"Choose override asset"}</button>
   </div>
   {library&&<MediaLibrary imagesOnly onSelect={asset=>{setSelected(asset);setProposal(null);setLibrary(false)}}/>}
   {selected&&<div className="flex items-center gap-2"><img src={selected.publicUrl} alt={selected.alt||selected.name} className="h-16 w-16 object-contain"/><span className="min-w-0 break-all text-xs">{selected.name}</span><button type="button" className={button} onClick={()=>{setSelected(null);setProposal(null)}}>Clear</button></div>}
   {proposal&&<div className="space-y-2 rounded-lg border p-3">
    <p className="font-medium">Confirm saved artwork change: {proposal.after.mode}</p>
    {typeof proposal.after.hero==="string"&&<img src={proposal.after.hero} alt="Proposed artwork" className="max-h-44 max-w-full object-contain"/>}
    <div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={busy} onClick={()=>void run(async()=>{const result=await confirm({data:{request:proposal.request,token:proposal.token}});setState(result);setProposal(null);setSelected(null);onApplied(result.storedHero);setMessage(result.auditRecorded?"Artwork policy saved and read back.":"Artwork saved; audit receipt could not be recorded. Contact an administrator.")})}>Apply artwork policy</button><button type="button" className={button} disabled={busy} onClick={()=>setProposal(null)}>Cancel preview</button></div>
   </div>}
  </div>}
  {busy&&<p role="status" className="text-xs">Checking saved artwork…</p>}
  {message&&<p role="status" className="text-xs">{message}</p>}
  {error&&<p role="alert" className="text-xs text-rose-400">{error}</p>}
 </details>;
}
