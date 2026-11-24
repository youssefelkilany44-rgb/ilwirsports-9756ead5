import type {SupabaseClient} from "@supabase/supabase-js";
import {supabaseAdmin} from "@/integrations/supabase/client.server";
import {assertStaff,STORE_WRITE_ROLES} from "@/lib/staff-guard.server";
import {canonicalMediaReference,locateMediaReferences,type MediaUsage} from "./media-usage";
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
 await assertStaff(actor,STORE_WRITE_ROLES);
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
 note:"Read-only known-source scan, includes historical page/store revisions. Not a deletion authorization; concurrent writes, unknown aliases and unindexed sources remain possible."};
}
