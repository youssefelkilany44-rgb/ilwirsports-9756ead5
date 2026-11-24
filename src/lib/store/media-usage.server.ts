import type {SupabaseClient} from "@supabase/supabase-js";
import {supabaseAdmin} from "@/integrations/supabase/client.server";
import {assertStaff,assertAdmin,STORE_WRITE_ROLES} from "@/lib/staff-guard.server";
import {canonicalMediaReference,locateMediaReferences,type MediaUsage} from "./media-usage";
import {mediaReferenceIndexResultSchema,mediaReferenceBackfillSchema,mediaReferenceBackfillResultSchema,type MediaReferenceCoverage} from "./media-reference-index";
import {readVerifiedMediaAsset} from "./media-library.server";
const db=supabaseAdmin as unknown as SupabaseClient;
const tables=[
 {table:"products",id:"id",fields:["thumb_url","video_url","video_poster_url","spin_frames","metadata"]},
 {table:"product_images",id:"id",fields:["url"]},
 {table:"store_collections",id:"id",fields:["hero_url"]},
 {table:"store_homepage_sections",id:"id",fields:["payload"]},
 {table:"store_versions",id:"id",fields:["snapshot"]},
 {table:"articles",id:"id",fields:["hero_url","metadata","body_md"]},
 {table:"store_visual_page_revisions",id:"page_id",fields:["document"],secondary:"revision"},
] as const;
export async function inspectMediaUsage(actor:string,id:string){
 const roles=await assertStaff(actor,STORE_WRITE_ROLES);
 const canBackfill=roles.includes("admin")||roles.includes("super_admin");
 const {data:indexData,error:indexError}=await db.rpc("inspect_store_media_reference_index",{p_actor:actor,p_asset:id});
 if(!indexError){
  const index=mediaReferenceIndexResultSchema.parse(indexData);
  if(index.assetId!==id)throw new Error("Media reference result mismatch.");
  return {assetId:id,usage:index.usage.map(r=>({surface:r.source,recordId:r.record_id+(r.record_revision?":r"+r.record_revision:""),field:r.field})),matchedCount:index.matchedCount,
   incompleteSources:index.coverage.filter(c=>!c.backfilled||c.gapCount>0).map(c=>c.source),complete:false as const,physicalDeletionAllowed:false as const,
   note:index.note,indexAvailable:true,coverage:index.coverage,canBackfill};
 }
 // Only a missing migration can use the older scan; any other error is visible.
 if(!["PGRST202","42883"].includes(indexError.code??""))throw new Error("Media reference index unavailable.");
 const asset=await readVerifiedMediaAsset(actor,id,false);
 const target=canonicalMediaReference(asset.publicUrl);
 if(!target)throw new Error("Invalid public media reference.");
 const matches:MediaUsage[]=[];const incomplete:string[]=[];
 for(const spec of tables){
  let offset=0;
  // A bounded inspection, not a transactional reverse reference index.
  for(;offset<5000;offset+=100){
   const cols=[spec.id,...("secondary" in spec?[spec.secondary]:[]),...spec.fields].join(",");
   let q=db.from(spec.table).select(cols).order(spec.id);
   if("secondary" in spec)q=q.order(spec.secondary);
   const {data,error}=await q.range(offset,offset+99);
   if(error){incomplete.push(spec.table);break;}
   const rows=(data??[]) as unknown as Record<string,unknown>[];
   for(const row of rows){
    const recordId=String(row[spec.id])+("secondary" in spec?":r"+row[spec.secondary]:"");
    for(const f of spec.fields)for(const field of locateMediaReferences(row[f],target,f))matches.push({surface:spec.table,recordId,field});
   }
   if(rows.length<100)break;
  }
  if(offset>=5000)incomplete.push(spec.table);
 }
 return {assetId:id,usage:matches.slice(0,500),matchedCount:matches.length,incompleteSources:incomplete,complete:false,physicalDeletionAllowed:false,
 indexAvailable:false,coverage:[] as MediaReferenceCoverage[],canBackfill:false,
 note:"Transactional reference index is not deployed. Read-only bounded scan includes historical page/store revisions; concurrent writes, unknown aliases and unindexed sources remain possible. Not a deletion authorization."};
}

export async function backfillMediaReferenceSource(actor:string,input:unknown){
 await assertAdmin(actor);
 const d=mediaReferenceBackfillSchema.parse(input);
 const {data,error}=await db.rpc("backfill_store_media_references",{p_actor:actor,p_source:d.source,p_request:d.requestId,p_limit:d.limit});
 if(error)throw new Error("Reference backfill refused or unavailable. Refresh coverage and retry the same request ID.");
 const result=mediaReferenceBackfillResultSchema.parse(data);
 if(result.requestId!==d.requestId||result.source!==d.source||result.processed>d.limit)throw new Error("Reference backfill receipt mismatch.");
 return result;
}
