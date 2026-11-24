import type {SupabaseClient} from "@supabase/supabase-js";
import {supabaseAdmin} from "@/integrations/supabase/client.server";
import {assertStaff,STORE_WRITE_ROLES} from "@/lib/staff-guard.server";
import {MEDIA_MAX,detectMediaMime,mediaPath,mediaCreateSchema,mediaListSchema,mediaEditSchema,type MediaAsset,type MediaJob,type MediaMime} from "./media-library";
const db=supabaseAdmin as unknown as SupabaseClient;
const staging=supabaseAdmin.storage.from("store-media-staging");
const published=supabaseAdmin.storage.from("store-assets");
const asset=(row:Omit<MediaAsset,"publicUrl">):MediaAsset=>({...row,publicUrl:published.getPublicUrl(row.path).data.publicUrl});
async function staff(actor:string){await assertStaff(actor,STORE_WRITE_ROLES)}
async function digest(bytes:ArrayBuffer){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),v=>v.toString(16).padStart(2,"0")).join("")}
function check(error:unknown){if(error)throw new Error("Media library unavailable. Check database and storage setup.")}
export async function createMediaUpload(actor:string,input:unknown){
 await staff(actor);const d=mediaCreateSchema.parse(input);const id=d.requestId;
 const {error}=await db.from("store_media_uploads").insert({id,actor,name:d.name,folder:d.folder,mime:d.mime,bytes:d.bytes});
 if(error&&error.code!=="23505")check(error);
 const job=await getJob(actor,id);
 if(job.name!==d.name||job.folder!==d.folder||job.mime!==d.mime||job.bytes!==d.bytes)throw new Error("Upload request ID conflict.");
 if(job.state!=="pending"||Date.parse(job.expires_at)<=Date.now())throw new Error("Upload already started or expired. Check status.");

 const path=actor+"/"+id;
 const {data,error:signError}=await staging.createSignedUploadUrl(path,{upsert:false});
 if(signError||!data){await db.from("store_media_uploads").update({state:"failed",failure:"Could not sign upload"}).eq("id",id).eq("actor",actor);throw new Error("Could not sign upload.")}
 return {id,path,token:data.token,signedUrl:data.signedUrl,expiresInSeconds:7200};
}
async function getJob(actor:string,id:string){
 const {data,error}=await db.from("store_media_uploads").select("id,actor,name,folder,mime,bytes,state,attempts,lease,lease_until,failure,asset_id,expires_at").eq("id",id).eq("actor",actor).maybeSingle();check(error);
 if(!data)throw new Error("Upload not found.");return data as MediaJob & {actor:string;name:string;folder:string;mime:MediaMime;bytes:number;lease:string|null;lease_until:string|null};
}
async function getAsset(id:string){const {data,error}=await db.from("store_media_assets").select("*").eq("id",id).single();check(error);return asset(data);}
export async function readVerifiedMediaAsset(actor:string,id:string,selectable=true){
 await staff(actor);const a=await getAsset(id);
 if(!a||a.path!==mediaPath(a.sha256,a.mime)||a.bytes<12||a.bytes>MEDIA_MAX||(selectable&&a.archived))throw new Error("Asset is not available.");
 const {data:info,error:infoError}=await published.info(a.path);
 if(infoError||!info||info.size!==a.bytes)throw new Error("Asset storage verification failed.");
 const {data:blob,error}=await published.download(a.path);
 if(error||!blob||blob.size!==a.bytes)throw new Error("Asset read-back failed.");
 const bytes=await blob.arrayBuffer();
 if(detectMediaMime(new Uint8Array(bytes))!==a.mime||await digest(bytes)!==a.sha256)throw new Error("Asset checksum or format mismatch.");
 return a;
}
export async function mediaUploadStatus(actor:string,id:string){
 await staff(actor);const j=await getJob(actor,id);return {id:j.id,state:j.state,attempts:j.attempts,failure:j.failure,asset:j.asset_id?await getAsset(j.asset_id):null,expiresAt:j.expires_at};
}
export async function finalizeMediaUpload(actor:string,id:string){
 await staff(actor);const j=await getJob(actor,id);
 if(j.state==="ready"&&j.asset_id)return {asset:await getAsset(j.asset_id),replayed:true};
 if(j.state==="cancelled"||j.attempts>=3||Date.parse(j.expires_at)<=Date.now())throw new Error("Upload cancelled, expired or retry limit reached.");
 if(j.state==="processing"&&Date.parse(j.lease_until??"")>Date.now())throw new Error("Upload is already processing.");
 const lease=crypto.randomUUID();const leaseUntil=new Date(Date.now()+300000).toISOString();
 const {data:claim,error:claimError}=await db.from("store_media_uploads").update({state:"processing",attempts:j.attempts+1,lease,lease_until:leaseUntil,failure:null}).eq("id",id).eq("actor",actor).eq("state",j.state).eq("attempts",j.attempts).select("id").maybeSingle();
 check(claimError);if(!claim)throw new Error("Upload state changed. Refresh status.");
 try {
  const stagedPath=actor+"/"+id;
  const {data:info,error:infoError}=await staging.info(stagedPath);
  if(infoError||!info||info.size!==j.bytes||info.size>MEDIA_MAX)throw new Error("Uploaded size does not match the declared file.");
  const {data:blob,error:readError}=await staging.download(stagedPath);
  if(readError||!blob||blob.size!==j.bytes)throw new Error("Private staging read-back failed.");
  const bytes=await blob.arrayBuffer();const mime=detectMediaMime(new Uint8Array(bytes));
  if(mime!==j.mime)throw new Error("Uploaded bytes do not match the declared supported format.");
  const sha=await digest(bytes);const path=mediaPath(sha,mime);
  await published.upload(path,bytes,{contentType:mime,upsert:false,cacheControl:"31536000"});
  const {data:storedInfo,error:storedInfoError}=await published.info(path);
  if(storedInfoError||!storedInfo||storedInfo.size!==j.bytes)throw new Error("Public asset size verification failed.");
  const {data:stored,error:storedError}=await published.download(path);
  if(storedError||!stored||stored.size!==j.bytes||await digest(await stored.arrayBuffer())!==sha)throw new Error("Public asset checksum verification failed.");
  const {data,error}=await db.rpc("finish_store_media_upload",{p_actor:actor,p_job:id,p_lease:lease,p_sha:sha,p_path:path});check(error);
  if(!data)throw new Error("Media receipt missing.");
  await staging.remove([stagedPath]);
  return {asset:asset(data),replayed:false};
 }catch(e){
  await db.from("store_media_uploads").update({state:"failed",failure:e instanceof Error?e.message.slice(0,300):"Processing failed",lease:null,lease_until:null}).eq("id",id).eq("actor",actor).eq("lease",lease);
  throw e;
 }
}
export async function cancelMediaUpload(actor:string,id:string){
 await staff(actor);const {data,error}=await db.from("store_media_uploads").update({state:"cancelled",failure:null}).eq("id",id).eq("actor",actor).in("state",["pending","failed"]).select("id").maybeSingle();check(error);
 if(!data)throw new Error("Only pending or failed uploads can be cancelled.");
 await staging.remove([actor+"/"+id]);return {id,state:"cancelled" as const};
}
export async function listMediaAssets(actor:string,input:unknown){
 await staff(actor);const d=mediaListSchema.parse(input);
 let q=db.from("store_media_assets").select("*").eq("archived",false).order("created_at",{ascending:false}).order("id").range(d.offset,d.offset+50);
 if(d.search)q=q.ilike("name","%"+d.search.replace(/_/g,"\\_")+"%");if(d.folder!==undefined)q=q.eq("folder",d.folder);if(d.mime)q=q.eq("mime",d.mime);
 const {data,error}=await q;check(error);const rows=data??[];return {items:rows.slice(0,50).map(asset),nextOffset:rows.length>50?d.offset+50:null};
}
export async function editMediaAsset(actor:string,input:unknown){
 await staff(actor);const d=mediaEditSchema.parse(input);
 const {data,error}=await db.from("store_media_assets").update({name:d.name,folder:d.folder,alt:d.alt,focal_x:d.focalX,focal_y:d.focalY,archived:d.archived,version:d.expected+1}).eq("id",d.id).eq("version",d.expected).select("*").maybeSingle();check(error);
 if(!data){
  const current=await getAsset(d.id);
  if(current.version===d.expected+1&&current.name===d.name&&current.folder===d.folder&&current.alt===d.alt&&Number(current.focal_x)===d.focalX&&Number(current.focal_y)===d.focalY&&current.archived===d.archived)return current;
  throw new Error("Media changed. Refresh before editing.");
 }
 return asset(data);
}
// Physical removal deliberately unavailable until all legacy and historical references are indexed.
