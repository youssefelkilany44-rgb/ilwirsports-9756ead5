import type {SupabaseClient} from "@supabase/supabase-js";
import {supabaseAdmin} from "@/integrations/supabase/client.server";
import {assertAdmin} from "@/lib/staff-guard.server";
import {mediaListSchema,mediaJobSchema,mediaJobsListSchema} from "./media-library";
import {mediaReferenceSources,mediaReferenceBackfillSchema,mediaReferenceIndexResultSchema,mediaReferenceBackfillResultSchema} from "./media-reference-index";
import {canonicalMediaAsset,mediaCatalogJobRow,mediaAssetListResult,mediaJobListResult,mediaLineageRow,mediaLineageResult,mediaUsageResult} from "./media-catalog-contracts";
import {z} from "zod";
const db=supabaseAdmin as unknown as SupabaseClient;
const columns="id,sha256,path,mime,bytes,name,folder,alt,focal_x,focal_y,version,archived";
function failure(): never { throw Error("media_catalog_unavailable"); }
async function admin(actor:string){if(!z.string().uuid().safeParse(actor).success)failure();await assertAdmin(actor);}
function boundedRows(raw:unknown,total:unknown,offset:number,limit:number){
 if(!Array.isArray(raw)||typeof total!=="number"||!Number.isSafeInteger(total)||total<0||raw.length!==Math.min(limit,Math.max(0,total-offset)))failure();
 return {rows:raw as unknown[],total:total as number};
}
function distinct<T extends {id:string}>(rows:T[]){if(new Set(rows.map(r=>r.id)).size!==rows.length)failure();return rows;}
function next(rows:unknown[],offset:number){const n=rows.length>50?offset+50:null;if(n!==null&&n>10000)failure();return n;}
function asset(raw:unknown){
 const a=canonicalMediaAsset(raw);
 const url=supabaseAdmin.storage.from("store-assets").getPublicUrl(a.path).data.publicUrl;
 const expected=new URL("/storage/v1/object/public/store-assets/"+a.path,process.env.SUPABASE_URL);
 if(url!==expected.href)failure();
 return {...a,publicUrl:url};
}
/** Internal server authority; actor is derived from authenticated MCP context. */
export async function listMediaAssets(actor:string,input:unknown){
 await admin(actor);const d=mediaListSchema.parse(input);
 if(d.mime==="application/pdf")failure();
 let q=db.from("store_media_assets").select(columns,{count:"exact"}).eq("archived",d.archived).neq("mime","application/pdf").order("created_at",{ascending:false}).order("id").range(d.offset,d.offset+50);
 if(d.search)q=q.ilike("name","%"+d.search.replace(/_/g,"\\_")+"%");
 if(d.folder!==undefined)q=q.eq("folder",d.folder);
 if(d.mime)q=q.eq("mime",d.mime);
 const {data,error,count}=await q;if(error!==null)failure();
 const {rows,total}=boundedRows(data,count,d.offset,51);const parsed=distinct(rows.map(asset));
 if(parsed.some(a=>a.archived!==d.archived||(d.folder!==undefined&&a.folder!==d.folder)||(d.mime&&a.mime!==d.mime)||!a.name.toLowerCase().includes(d.search.toLowerCase())))failure();
 return mediaAssetListResult.parse({items:parsed.slice(0,50),nextOffset:next(parsed,d.offset),total,basis:"persisted_receipts_not_fresh_storage_verification"});
}
export async function listMediaJobs(actor:string,input:unknown){
 await admin(actor);const d=mediaJobsListSchema.parse(input);
 const {data,error,count}=await db.from("store_media_uploads").select("id,actor,name,mime,bytes,state,attempts,failure,asset_id,created_at,expires_at,origin_kind",{count:"exact"}).eq("actor",actor).order("created_at",{ascending:false}).order("id").range(d.offset,d.offset+50);
 if(error!==null)failure();const {rows,total}=boundedRows(data,count,d.offset,51);
 const parsed=distinct(rows.map(r=>mediaCatalogJobRow.parse(r)));
 if(parsed.some(r=>r.actor!==actor||(r.state==="ready")!==(r.asset_id!==null)))failure();
 return mediaJobListResult.parse({items:parsed.slice(0,50).map(({actor:_actor,failure:detail,...r})=>({...r,failure:detail===null?null:"Processing failed; inspect the authorized job status."})),nextOffset:next(parsed,d.offset),total});
}
function validOriginUrl(value:string){
 if(!/^https:\/\/[A-Za-z0-9.-]+\/[A-Za-z0-9/_.-]+(?![\s\S])/.test(value))return false;
 const url=new URL(value);
 if(url.href!==value||! /\.(?:jpe?g|png|webp)$/i.test(url.pathname))return false;
 const storage=process.env.SUPABASE_URL?new URL(process.env.SUPABASE_URL).origin:null;
 return (url.origin==="https://ilwirsports.app"&&url.pathname.startsWith("/store/"))||
 (url.origin===storage&&/^\/storage\/v1\/object\/public\/(store-assets|branding|article-images)\//.test(url.pathname));
}
export async function getMediaLineage(actor:string,rawId:string){
 await admin(actor);const {id}=mediaJobSchema.parse({id:rawId});
 const a=await db.from("store_media_assets").select(columns).eq("id",id).maybeSingle();
 if(a.error!==null)failure();const item=canonicalMediaAsset(a.data);if(item.id!==id)failure();
 const {data,error,count}=await db.from("store_media_uploads").select("id,created_at,asset_id,state,origin_kind,origin_source_id,origin_source_sha,origin_url,origin_transform,expected_sha256,output_width,output_height",{count:"exact"}).eq("asset_id",id).eq("state","ready").order("created_at",{ascending:false}).order("id").limit(101);
 if(error!==null)failure();const {rows,total}=boundedRows(data,count,0,101);
 const parsed=distinct(rows.map(r=>mediaLineageRow.parse(r)));
 for(const r of parsed){
  if(r.asset_id!==id)failure();
  const {origin_kind:k,origin_source_id:s,origin_source_sha:h,origin_url:u,origin_transform:t,expected_sha256:e,output_width:w,output_height:y}=r;
  if(k==="legacy"||k==="upload"){if([s,h,u,t,e,w,y].some(v=>v!==null))failure();continue;}
  if(!h||e!==item.sha256||!w||!y||w*y>4000000)failure();
  if(k==="import"){if(s!==null||t!==null||!u||!validOriginUrl(u)||h!==e||!["image/jpeg","image/png","image/webp"].includes(item.mime))failure();}
  else if(!s||u!==null||!t||w>t.width||y>t.height||item.mime!=="image/webp")failure();
 }
 return mediaLineageResult.parse({assetId:id,sha256:item.sha256,receipts:parsed.slice(0,100).map(({id:jobId,created_at:createdAt,asset_id:_assetId,state:_state,...r})=>({jobId,createdAt,...r})),truncated:parsed.length>100,total});
}
export async function inspectMediaUsage(actor:string,rawId:string){
 await admin(actor);const {id}=mediaJobSchema.parse({id:rawId});
 const {data,error}=await db.rpc("inspect_store_media_reference_index",{p_actor:actor,p_asset:id});
 if(error!==null)failure();const r=mediaReferenceIndexResultSchema.parse(data);
 if(r.assetId!==id||r.usage.length!==Math.min(500,r.matchedCount)||new Set(r.usage.map(x=>JSON.stringify([x.source,x.record_id,x.record_revision,x.field]))).size!==r.usage.length)failure();
 return mediaUsageResult.parse({assetId:id,usage:r.usage.map(x=>({surface:x.source,recordId:x.record_id+(x.record_revision?":r"+x.record_revision:""),field:x.field})),matchedCount:r.matchedCount,incompleteSources:mediaReferenceSources.filter(source=>!r.coverage.some(c=>c.source===source&&c.backfilled&&c.gapCount===0)),complete:false,physicalDeletionAllowed:false,note:"Bounded reference index; never authorizes physical deletion.",indexAvailable:true,coverage:r.coverage,canBackfill:true});
}
export async function backfillMediaReferenceSource(actor:string,input:unknown){
 await admin(actor);const d=mediaReferenceBackfillSchema.parse(input);
 const {data,error}=await db.rpc("backfill_store_media_references",{p_actor:actor,p_source:d.source,p_request:d.requestId,p_limit:d.limit});
 if(error!==null)failure();const r=mediaReferenceBackfillResultSchema.parse(data);
 if(r.requestId!==d.requestId||r.source!==d.source||r.processed>d.limit||r.scanned<r.processed)failure();return r;
}
