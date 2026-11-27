import {canonicalJson} from "./mutation-protocol.server";
import {readCappedResponseBody} from "@/lib/capped-response-body.server";
import {verifyGif,MAX_GIF_BYTES} from "./media-gif";
import {isRasterMime,mediaTransformSchema} from "./media-raster";
import type {SupabaseClient} from "@supabase/supabase-js";
import {supabaseAdmin} from "@/integrations/supabase/client.server";
import {assertAdmin} from "@/lib/staff-guard.server";
import {canonicalMediaAsset,mediaCatalogAssetRow,mediaUploadJobRow,mediaUploadTicket,mediaUploadFinalReceipt,mediaUploadStatusReceipt,mediaUploadCancelReceipt,mediaDerivativeReceipt,mediaImportReceipt} from "./media-catalog-contracts";
import {mediaSignedPutUrl} from "./media-upload-client";
import {trustedArtworkUrl} from "./media-import.server";
import {MEDIA_MAX,detectMediaMime,mediaPath,mediaCreateSchema,mediaJobSchema,mediaEditSchema,mediaImportSchema,type MediaAsset} from "./media-library";
const db=supabaseAdmin as unknown as SupabaseClient;
const staging=supabaseAdmin.storage.from("store-media-staging");
const published=supabaseAdmin.storage.from("store-assets");
const columns="id,sha256,path,mime,bytes,name,folder,alt,focal_x,focal_y,version,archived";
function publicUrl(path:string){
 const url=published.getPublicUrl(path).data.publicUrl;
 const base=new URL(process.env.SUPABASE_URL??"");
 if(base.protocol!=="https:"||base.username||base.password||base.pathname!=="/"||base.search||base.hash)throw Error("Storage configuration invalid.");
 if(url!==new URL("/storage/v1/object/public/store-assets/"+path,base).href)throw Error("Media URL scope mismatch.");
 return url;
}
function asset(row:unknown):MediaAsset{
 const a=canonicalMediaAsset(mediaCatalogAssetRow.strip().parse(row));
 return {...a,publicUrl:publicUrl(a.path)};
}
async function staff(actor:string){mediaJobSchema.parse({id:actor});await assertAdmin(actor)}
async function privateStaging(){const {data,error}=await supabaseAdmin.storage.getBucket("store-media-staging");if(error||!data||data.public!==false)throw new Error("Private staging is unavailable or misconfigured.");}
function ensurePublishable(mime:string){if(mime==="application/pdf")throw new Error("Public PDF uploads are held until document scanning is available. Paid originals belong in private product storage.");}
async function digest(bytes:ArrayBuffer){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),v=>v.toString(16).padStart(2,"0")).join("")}
async function verifyPublicBytes(a:{path:string;mime:string;bytes:number;sha256:string}){
 const url=publicUrl(a.path);
 const response=await fetch(url,{redirect:"manual",credentials:"omit",signal:AbortSignal.timeout(15000),headers:{accept:a.mime}});
 if(!response.ok||response.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!==a.mime){await response.body?.cancel().catch(()=>undefined);throw new Error("Public asset HTTP or content type verification failed.");}
 const raw=await readCappedResponseBody(response,a.bytes);
 if(raw.byteLength!==a.bytes||await digest(Uint8Array.from(raw).buffer)!==a.sha256||detectMediaMime(raw)!==a.mime)throw new Error("Public asset byte verification failed.");
 return raw;
}
function check(error:unknown){if(error)throw new Error("Media library unavailable. Check database and storage setup.")}
type MediaOrigin={
 origin_kind:"legacy"|"upload"|"import"|"derivative";
 origin_source_id:string|null;origin_source_sha:string|null;origin_url:string|null;
 origin_transform:{mode:"contain"|"crop";width:number;height:number;focalX:number;focalY:number}|null;
 expected_sha256:string|null;output_width:number|null;output_height:number|null;
};
const uploadOrigin:MediaOrigin={origin_kind:"upload",origin_source_id:null,origin_source_sha:null,origin_url:null,origin_transform:null,expected_sha256:null,output_width:null,output_height:null};
const originColumns="origin_kind,origin_source_id,origin_source_sha,origin_url,origin_transform,expected_sha256,output_width,output_height";
const getOrigin=(row:MediaOrigin):MediaOrigin=>({origin_kind:row.origin_kind,origin_source_id:row.origin_source_id,origin_source_sha:row.origin_source_sha,origin_url:row.origin_url,origin_transform:row.origin_transform,expected_sha256:row.expected_sha256,output_width:row.output_width,output_height:row.output_height});
async function ensureJob(actor:string,input:unknown,origin:MediaOrigin=uploadOrigin){
 await staff(actor);const d=mediaCreateSchema.parse(input);ensurePublishable(d.mime);if(d.mime==="image/gif"&&d.bytes>MAX_GIF_BYTES)throw new Error("GIF must be at most 4 MB.");if(isRasterMime(d.mime)&&d.bytes>8*1024*1024)throw new Error("Raster must be at most 8 MB.");await privateStaging();const id=d.requestId;
 const {error}=await db.from("store_media_uploads").insert({id,actor,name:d.name,folder:d.folder,mime:d.mime,bytes:d.bytes,...origin});
 if(error&&error.code!=="23505")check(error);
 const job=await getJob(actor,id);
 if(job.name!==d.name||job.folder!==d.folder||job.mime!==d.mime||job.bytes!==d.bytes||canonicalJson(getOrigin(job))!==canonicalJson(origin))throw new Error("Upload request ID conflict.");
 return job;
}
export async function createMediaUpload(actor:string,input:unknown){
 const job=await ensureJob(actor,input),id=job.id;
 if(job.state!=="pending"||Date.parse(job.expires_at)<=Date.now())throw new Error("Upload already started or expired. Check status.");
 const path=actor+"/"+id;
 const {data,error:signError}=await staging.createSignedUploadUrl(path,{upsert:false});
 if(signError||!data)throw new Error("Could not sign upload; retry the original request ID.");
 if(data.path!==path)throw new Error("Signed upload path mismatch.");
 const signedUrl=mediaSignedPutUrl(process.env.SUPABASE_URL??"",path,data.token,actor);
 return mediaUploadTicket.parse({id,path,token:data.token,signedUrl,expiresInSeconds:7200});
}
async function getJob(actor:string,id:string){
 const {data,error}=await db.from("store_media_uploads").select("id,actor,name,folder,mime,bytes,state,attempts,lease,lease_until,failure,asset_id,expires_at,"+originColumns).eq("id",id).eq("actor",actor).maybeSingle();check(error);
 const j=mediaUploadJobRow.parse(data);
 if(j.id!==id||j.actor!==actor||(j.state==="ready")!==(j.asset_id!==null)||(j.state==="processing")!==(j.lease!==null&&j.lease_until!==null)||(j.lease===null)!==(j.lease_until===null))throw Error("Upload receipt mismatch.");
 const {origin_kind:k,origin_source_id:source,origin_source_sha:sha,origin_url:url,origin_transform:t,expected_sha256:e,output_width:w,output_height:h}=j;
 if(k==="legacy"||k==="upload"){if([source,sha,url,t,e,w,h].some(x=>x!==null))throw Error("Upload origin mismatch.");}
 else if(!sha||!e||!w||!h||w*h>4000000)throw Error("Upload origin mismatch.");
 else if(k==="import"){if(source!==null||t!==null||!url||trustedArtworkUrl(url,process.env.SUPABASE_URL)!==url||sha!==e||!isRasterMime(j.mime))throw Error("Import origin mismatch.");}
 else if(!source||url!==null||!t||j.mime!=="image/webp"||w>t.width||h>t.height)throw Error("Derivative origin mismatch.");
 return j;
}
async function getAsset(id:string){
 mediaJobSchema.parse({id});const {data,error}=await db.from("store_media_assets").select(columns).eq("id",id).single();check(error);
 const a=asset(data);if(a.id!==id)throw Error("Media identity mismatch.");return a;
}
export async function readVerifiedMediaAsset(actor:string,id:string,selectable=true){
 await staff(actor);const a=await getAsset(id);
 if(!a||a.path!==mediaPath(a.sha256,a.mime)||a.bytes<12||a.bytes>MEDIA_MAX||(selectable&&a.archived))throw new Error("Asset is not available.");
 const {data:info,error:infoError}=await published.info(a.path);
 if(infoError||!info||info.size!==a.bytes)throw new Error("Asset storage verification failed.");
 const raw=await verifyPublicBytes(a);
 if(a.mime==="video/mp4"||a.mime==="video/webm")await (await import("./media-video.server")).verifyVideoContainer(raw,a.mime);
 else if(a.mime==="image/gif")verifyGif(raw);
 else if(isRasterMime(a.mime))await (await import("./media-raster.server")).verifyRaster(raw);
 return a;
}
export async function mediaUploadStatus(actor:string,id:string){
 await staff(actor);mediaJobSchema.parse({id});const j=await getJob(actor,id);
 const a=j.asset_id?await readVerifiedMediaAsset(actor,j.asset_id,false):null;
 if(a&&(a.bytes!==j.bytes||a.mime!==j.mime||(j.expected_sha256&&a.sha256!==j.expected_sha256)))throw Error("Upload asset receipt mismatch.");
 return mediaUploadStatusReceipt.parse({id:j.id,state:j.state,attempts:j.attempts,failure:j.failure===null?null:"Processing failed; inspect the authorized job status.",asset:a,expiresAt:j.expires_at,origin:getOrigin(j)});
}
export async function finalizeMediaUpload(actor:string,id:string){
 await staff(actor);mediaJobSchema.parse({id});const j=await getJob(actor,id);
 if(j.state==="ready"&&j.asset_id){const status=await mediaUploadStatus(actor,id);if(!status.asset)throw Error("Media receipt unavailable.");return mediaUploadFinalReceipt.parse({asset:status.asset,replayed:true});}
 ensurePublishable(j.mime);await privateStaging();
 const {data:bucket,error:bucketError}=await supabaseAdmin.storage.getBucket("store-assets");
 if(bucketError||!bucket||bucket.public!==true)throw new Error("Public artwork bucket unavailable.");
 if(j.state==="cancelled"||j.attempts>=3||Date.parse(j.expires_at)<=Date.now())throw new Error("Upload cancelled, expired or retry limit reached.");
 if(j.state==="processing"&&Date.parse(j.lease_until??"")>Date.now())throw new Error("Upload is already processing.");
 const lease=crypto.randomUUID();const leaseUntil=new Date(Date.now()+300000).toISOString();
 const {data:claim,error:claimError}=await db.from("store_media_uploads").update({state:"processing",attempts:j.attempts+1,lease,lease_until:leaseUntil,failure:null}).eq("id",id).eq("actor",actor).eq("state",j.state).eq("attempts",j.attempts).select("id").maybeSingle();
 check(claimError);if(claim?.id!==id)throw new Error("Upload state changed. Refresh status.");
 try {
  const stagedPath=actor+"/"+id;
  const {data:info,error:infoError}=await staging.info(stagedPath);
  if(infoError||!info||info.size!==j.bytes||info.size>MEDIA_MAX)throw new Error("Uploaded size does not match the declared file.");
  const {data:blob,error:readError}=await staging.download(stagedPath);
  if(readError||!blob||blob.size!==j.bytes)throw new Error("Private staging read-back failed.");
  const bytes=await blob.arrayBuffer();const mime=detectMediaMime(new Uint8Array(bytes));
  if(mime!==j.mime)throw new Error("Uploaded bytes do not match the declared supported format.");
  if(mime==="image/gif")verifyGif(new Uint8Array(bytes));
   if(mime==="video/mp4"||mime==="video/webm")await (await import("./media-video.server")).verifyVideoContainer(new Uint8Array(bytes),mime);
  if(isRasterMime(mime))await (await import("./media-raster.server")).verifyRaster(new Uint8Array(bytes));
  await staff(actor);
  const current=await getJob(actor,id);
  if(current.lease!==lease||current.state!=="processing"||Date.parse(current.lease_until??"")<=Date.now())throw new Error("Upload lease lost.");
  const sha=await digest(bytes);
  if(j.expected_sha256&&j.expected_sha256!==sha)throw new Error("Output does not match its immutable lineage checksum.");
  const derivativeHash=/^Derivative [a-f0-9-]{36} (?:crop|contain) [0-9]+x[0-9]+ ([a-f0-9]{64})\.webp$/.exec(j.name)?.[1];
  const importHash=/^Import [a-f0-9]{64} ([a-f0-9]{64})\.(?:jpg|png|webp)$/.exec(j.name)?.[1];
  if((derivativeHash&&sha!==derivativeHash)||(importHash&&sha!==importHash))throw new Error("Generated file does not match its requested checksum.");
  const path=mediaPath(sha,mime);
  // An earlier attempt may have published these exact immutable bytes before its receipt committed.
  // A duplicate or ambiguous storage response cannot establish failure or success: verify the object below.
  try { await published.upload(path,bytes,{contentType:mime,upsert:false,cacheControl:"31536000"}); } catch { /* read-back decides whether the exact immutable object is available */ }
  const {data:storedInfo,error:storedInfoError}=await published.info(path);
  if(storedInfoError||!storedInfo||storedInfo.size!==j.bytes)throw new Error("Public asset size verification failed.");
  await verifyPublicBytes({path,mime,bytes:j.bytes,sha256:sha});
  const {data,error}=await db.rpc("finish_store_media_upload",{p_actor:actor,p_job:id,p_lease:lease,p_sha:sha,p_path:path});check(error);
  const a=asset(data);
  if(a.path!==path||a.sha256!==sha||a.mime!==mime||a.bytes!==j.bytes)throw Error("Media final receipt mismatch.");
  const finished=await getJob(actor,id);
  if(finished.state!=="ready"||finished.asset_id!==a.id)throw Error("Media final receipt not confirmed.");
  await staging.remove([stagedPath]).catch(()=>undefined);
  return mediaUploadFinalReceipt.parse({asset:a,replayed:false});
 }catch(e){
  await db.from("store_media_uploads").update({state:"failed",failure:"Processing failed; inspect the authorized job status.",lease:null,lease_until:null}).eq("id",id).eq("actor",actor).eq("lease",lease);
  throw e;
 }
}
export async function cancelMediaUpload(actor:string,id:string){
 await staff(actor);mediaJobSchema.parse({id});const current=await getJob(actor,id);if(current.state==="cancelled")return mediaUploadCancelReceipt.parse({id,state:"cancelled"});const {data,error}=await db.from("store_media_uploads").update({state:"cancelled",failure:null}).eq("id",id).eq("actor",actor).in("state",["pending","failed"]).select("id").maybeSingle();check(error);
 if(data?.id!==id)throw new Error("Only pending or failed uploads can be cancelled.");
 await staging.remove([actor+"/"+id]).catch(()=>undefined);return mediaUploadCancelReceipt.parse({id,state:"cancelled"});
}
export async function editMediaAsset(actor:string,input:unknown){
 await staff(actor);const d=mediaEditSchema.parse(input);
 if(!Number.isSafeInteger(d.expected)||d.expected>=2147483647)throw Error("Invalid media version.");
 const before=await getAsset(d.id);
 const matches=(r:MediaAsset)=>r.id===d.id&&r.version===d.expected+1&&r.name===d.name&&r.folder===d.folder&&r.alt===d.alt&&r.focal_x===d.focalX&&r.focal_y===d.focalY&&r.archived===d.archived;
 if(matches(before))return before;
 if(before.version!==d.expected)throw Error("Media changed. Refresh before editing.");
 const {data,error}=await db.from("store_media_assets").update({name:d.name,folder:d.folder,alt:d.alt,focal_x:d.focalX,focal_y:d.focalY,archived:d.archived,version:d.expected+1}).eq("id",d.id).eq("version",d.expected).select(columns).maybeSingle();check(error);
 const r=data?asset(data):await getAsset(d.id);
 if(!matches(r)||r.sha256!==before.sha256||r.path!==before.path||r.bytes!==before.bytes||r.mime!==before.mime)throw Error("Media change receipt unavailable. Refresh before editing.");
 return r;
}
// Physical removal deliberately unavailable until all legacy and historical references are indexed.


/** A derived file is a new immutable asset, not an edit of the original.
 * Content-addressed request identity is bound to actor and exact output bytes.
 */
export async function createMediaDerivative(actor:string,input:unknown){
 await staff(actor);const d=mediaTransformSchema.parse(input);
 const source=await readVerifiedMediaAsset(actor,d.id);
 if(!isRasterMime(source.mime))throw new Error("Choose a static JPEG, PNG or WebP asset.");
 const {data:blob,error}=await published.download(source.path);
 if(error||!blob||blob.size!==source.bytes)throw new Error("Source artwork read-back failed.");
 const raw=await blob.arrayBuffer();
 if(await digest(raw)!==source.sha256)throw new Error("Source artwork changed.");
 const output=await (await import("./media-raster.server")).transformRaster(new Uint8Array(raw),d);
 const bytes=Uint8Array.from(output.bytes).buffer;
 if(bytes.byteLength>MEDIA_MAX)throw new Error("Derived artwork exceeds the storage limit.");
 const sha=await digest(bytes);
 const key=await digest(new TextEncoder().encode(JSON.stringify(["lineage-v1",actor,source.id,source.sha256,d.width,d.height,d.mode,d.focalX,d.focalY,sha])).buffer);
 const id=key.slice(0,8)+"-"+key.slice(8,12)+"-4"+key.slice(13,16)+"-8"+key.slice(17,20)+"-"+key.slice(20,32);
 const name="Derivative "+source.id+" "+d.mode+" "+d.width+"x"+d.height+" "+sha+".webp";
 const job=await ensureJob(actor,{requestId:id,name,folder:"derivatives",mime:"image/webp",bytes:bytes.byteLength,publicLicensed:true},{...uploadOrigin,origin_kind:"derivative",origin_source_id:source.id,origin_source_sha:source.sha256,origin_transform:{mode:d.mode,width:d.width,height:d.height,focalX:d.focalX,focalY:d.focalY},expected_sha256:sha,output_width:output.width,output_height:output.height});
 if(job.state==="ready"&&job.asset_id){
  const existing=await readVerifiedMediaAsset(actor,job.asset_id,false);
  if(existing.sha256!==sha)throw new Error("Derivative receipt does not match generated bytes.");
  return mediaDerivativeReceipt.parse({asset:existing,sourceId:source.id,sourceSha256:source.sha256,width:output.width,height:output.height,replayed:true});
 }
 if(job.state==="cancelled"||job.attempts>=3||Date.parse(job.expires_at)<=Date.now())throw new Error("Derivative job is cancelled, expired or exhausted.");
 const path=actor+"/"+id;
 await staging.upload(path,bytes,{contentType:"image/webp",upsert:false,cacheControl:"0"});
 const {data:staged,error:readError}=await staging.download(path);
 if(readError||!staged||staged.size!==bytes.byteLength||await digest(await staged.arrayBuffer())!==sha){
  const current=await getJob(actor,id);
  if(current.state!=="ready"||!current.asset_id)throw new Error("Derivative staging checksum mismatch.");
 }
 const result=await finalizeMediaUpload(actor,id);
 if(result.asset.sha256!==sha)throw new Error("Derivative receipt checksum mismatch.");
 return mediaDerivativeReceipt.parse({...result,sourceId:source.id,sourceSha256:source.sha256,width:output.width,height:output.height});
}
export async function importMediaArtwork(actor:string,input:unknown){
 await staff(actor);
 const d=mediaImportSchema.parse(input);
 const source=await (await import("./media-import.server")).fetchTrustedArtwork(d.url,process.env.SUPABASE_URL);
 const dimensions=await (await import("./media-raster.server")).verifyRaster(source.bytes);
 const bytes=Uint8Array.from(source.bytes).buffer,sha=await digest(bytes);
 const sourceKey=await digest(new TextEncoder().encode(source.url).buffer);
 const key=await digest(new TextEncoder().encode(JSON.stringify(["lineage-v1",actor,sourceKey,sha,d.folder])).buffer);
 const id=key.slice(0,8)+"-"+key.slice(8,12)+"-4"+key.slice(13,16)+"-8"+key.slice(17,20)+"-"+key.slice(20,32);
 const name="Import "+sourceKey+" "+sha+"."+mediaPath(sha,source.mime).split(".").pop();
 const job=await ensureJob(actor,{requestId:id,name,folder:d.folder,mime:source.mime,bytes:bytes.byteLength,publicLicensed:true},{...uploadOrigin,origin_kind:"import",origin_source_sha:sha,origin_url:source.url,expected_sha256:sha,output_width:dimensions.width,output_height:dimensions.height});
 if(job.state==="ready"&&job.asset_id){
  const existing=await readVerifiedMediaAsset(actor,job.asset_id,false);
  if(existing.sha256!==sha)throw new Error("Import receipt checksum mismatch.");
  return mediaImportReceipt.parse({asset:existing,sourceUrl:source.url,replayed:true});
 }
 if(job.state==="cancelled"||job.attempts>=3||Date.parse(job.expires_at)<=Date.now())throw new Error("Import job is cancelled, expired or exhausted.");
 const path=actor+"/"+id;
 await staging.upload(path,bytes,{contentType:source.mime,upsert:false,cacheControl:"0"});
 const {data:staged,error}=await staging.download(path);
 if(error||!staged||staged.size!==bytes.byteLength||await digest(await staged.arrayBuffer())!==sha){
  const current=await getJob(actor,id);
  if(current.state!=="ready"||!current.asset_id)throw new Error("Import staging checksum mismatch.");
 }
 const result=await finalizeMediaUpload(actor,id);
 if(result.asset.sha256!==sha)throw new Error("Import receipt checksum mismatch.");
 return mediaImportReceipt.parse({...result,sourceUrl:source.url});
}
