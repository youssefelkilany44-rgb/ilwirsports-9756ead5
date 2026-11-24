import {getPublicStoreClient} from "@/lib/store-public-client.server";
import {supabaseAdmin} from "@/integrations/supabase/client.server";
import {PUBLIC_PRODUCTS_VIEW,readPublicProductRows,hydratePublicProductChildren} from "@/lib/store-public-catalogue.server";
import {resolveProductMedia} from "./product-media-resolver";
import {projectReleasedCollections,selectReleasedCollections,collectionPageInput,collectionSourceInput} from "./collection-release";
async function currentReleaseCollections(){
 const {data:deployment,error}=await supabaseAdmin.from("store_deployment").select("active_version_id").maybeSingle();
 if(error)throw new Error("Collection release unavailable.");
 if(!deployment?.active_version_id)return [];
 const {data:version,error:versionError}=await supabaseAdmin.from("store_versions").select("snapshot").eq("id",deployment.active_version_id).maybeSingle();
 if(versionError)throw new Error("Collection release unavailable.");
 if(!version?.snapshot)return [];
 const client=getPublicStoreClient(),now=new Date().toISOString(),current=[];
 for(let offset=0;offset<5000;offset+=100){
  const {data,error:currentError}=await client.from("store_collections").select("id,slug,title,subtitle,hero_url,sort,status,draft_of,publish_at")
   .eq("status","published").is("draft_of",null).or("publish_at.is.null,publish_at.lte."+now).order("id").range(offset,offset+99);
  if(currentError)throw new Error("Public collections unavailable.");
  current.push(...(data??[]));if((data??[]).length<100){
   const {data:latest,error:latestError}=await supabaseAdmin.from("store_deployment").select("active_version_id").maybeSingle();
   if(latestError||latest?.active_version_id!==deployment.active_version_id)throw new Error("Collection release changed. Refresh.");
   return projectReleasedCollections(version.snapshot,current);
  }
 }
 throw new Error("Collection directory exceeds its verified read limit.");
}
export async function readVisualCollections(input:unknown){
 const d=collectionSourceInput.parse(input);
 return selectReleasedCollections(await currentReleaseCollections(),d.slugs,d.latest);
}
export async function readPublicCollection(input:unknown){
 const d=collectionPageInput.parse(input);
 const collection=(await currentReleaseCollections()).find(c=>c.slug===d.slug);
 if(!collection)return null;
 const client=getPublicStoreClient();
 const products=await readPublicProductRows<Record<string,any>>(columns=>client.from(PUBLIC_PRODUCTS_VIEW).select(columns)
  .eq("collection_id",collection.id).eq("catalog_visible",true).order("sort").order("id").range(d.offset,d.offset+24));
 const items=await hydratePublicProductChildren(client,products.slice(0,24));
 return {collection,products:items.map(p=>({slug:String(p.slug),title:String(p.title),image:resolveProductMedia(p).grid})),nextOffset:products.length>24?d.offset+24:null};
}
