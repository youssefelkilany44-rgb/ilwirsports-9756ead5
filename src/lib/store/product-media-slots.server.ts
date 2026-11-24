import type {SupabaseClient} from "@supabase/supabase-js";
import {supabaseAdmin} from "@/integrations/supabase/client.server";
import {assertStaff,STORE_WRITE_ROLES} from "@/lib/staff-guard.server";
import {readVerifiedMediaAsset} from "./media-library.server";
import {productMediaSlotRequest,productMediaSlotReceiptInput,productMediaSlotReceiptSchema,type ProductMediaSlotRequest} from "./product-media-slots";
import {safeThemeMedia} from "./homepage-theme";
import {issueConfirmToken,verifyConfirmToken,fingerprintConfirmState} from "@/lib/mcp/tools/_confirm-token";
import {canonicalJson} from "./mutation-protocol.server";
const db=supabaseAdmin as unknown as SupabaseClient,TOOL="store_product_media_slot";
const fail=(e:unknown)=>{if(e)throw new Error("Product media slot storage unavailable.")};
const fp=(r:ProductMediaSlotRequest)=>fingerprintConfirmState(canonicalJson(r));
const variantId=(slot:string)=>slot.startsWith("variant:")?slot.slice(8):null;
async function staff(actor:string){await assertStaff(actor,STORE_WRITE_ROLES)}
export async function getProductMediaSlots(actor:string,productId:string){
 await staff(actor);
 const [p,g,v,s]=await Promise.all([
  db.from("products").select("id,title,slug,status").eq("id",productId).maybeSingle(),
  db.from("product_images").select("id,url,alt,position").eq("product_id",productId).order("position").order("id"),
  db.from("product_variants").select("id,size,color,sku").eq("product_id",productId).order("id"),
  db.from("store_product_media_slots").select("slot_key,asset_id,gallery_image_id,version,asset_path").eq("product_id",productId).order("slot_key")
 ]);
 [p,g,v,s].forEach(x=>fail(x.error));if(!p.data)throw new Error("Product unavailable.");
 return {product:p.data as {id:string;title:string;slug:string;status:string},gallery:(g.data??[]) as {id:string;url:string;alt:string|null;position:number}[],variants:(v.data??[]) as {id:string;size:string|null;color:string|null;sku:string|null}[],slots:(s.data??[]) as {slot_key:string;asset_id:string|null;gallery_image_id:string|null;asset_path:string|null;version:number}[]};
}
async function previewSource(actor:string,r:ProductMediaSlotRequest){
 if(r.assetId){const asset=await readVerifiedMediaAsset(actor,r.assetId);if(!asset.mime.startsWith("image/"))throw new Error("Choose verified public artwork.");return {url:asset.publicUrl,alt:asset.alt,sourceId:asset.id,sha256:asset.sha256};}
 if(r.galleryImageId){
  const {data,error}=await db.from("product_images").select("id,url,alt").eq("id",r.galleryImageId).eq("product_id",r.productId).maybeSingle();fail(error);
  if(!data||!safeThemeMedia(data.url)||!/\.(?:jpe?g|png|webp|gif|avif)$/i.test(new URL(data.url,"https://ilwirsports.app").pathname))throw new Error("Choose approved artwork belonging to this product.");
  return {url:data.url as string,alt:data.alt as string|null,sourceId:data.id as string,sha256:null};
 }
 return null;
}
export async function previewProductMediaSlot(actor:string,input:unknown){
 const r=productMediaSlotRequest.parse(input),state=await getProductMediaSlots(actor,r.productId);
 if(state.product.status==="archived"||variantId(r.slot)&&!state.variants.some(v=>v.id===variantId(r.slot)))throw new Error("Product or variant unavailable.");
 const current=state.slots.find(s=>s.slot_key===r.slot);
 if((current?.version??0)!==r.expected)throw new Error("Media slot changed. Reload.");
 const source=await previewSource(actor,r);
 const request={...r,sourceKey:source?.sha256??source?.url??null};
 return {request,before:current??null,source,token:issueConfirmToken({actorId:actor,tool:TOOL,target:r.productId,fingerprint:fp(request)})};
}
export async function confirmProductMediaSlot(actor:string,input:unknown,token:string){
 await staff(actor);const r=productMediaSlotRequest.parse(input);
 if(r.sourceKey===undefined)throw new Error("Preview the exact source first.");
 const verified=verifyConfirmToken({token,actorId:actor,tool:TOOL,target:r.productId,fingerprint:fp(r)});
 if(!verified.ok)throw new Error("Media slot confirmation refused.");
 const {data:prior,error:priorError}=await db.from("store_product_media_slot_receipts").select("request,result,actor").eq("request_id",r.requestId).maybeSingle();fail(priorError);
 // RPC owns exact receipt replay and stale fencing. Skip source validation only
 // for an existing request, which the RPC then compares to the entire request.
 if(!prior){const source=await previewSource(actor,r);if((source?.sha256??source?.url??null)!==r.sourceKey)throw new Error("Approved artwork changed; preview again.");}
 const {data,error}=await db.rpc("mutate_store_product_media_slot",{p_actor:actor,p_product:r.productId,p_slot:r.slot,p_variant:variantId(r.slot),p_expected:r.expected,p_request:r.requestId,p_asset:r.assetId,p_gallery:r.galleryImageId,p_source:r.sourceKey});
 fail(error);
 const receipt=productMediaSlotReceiptSchema.parse(data);
 if(receipt.requestId!==r.requestId||receipt.slot.product_id!==r.productId||receipt.slot.slot_key!==r.slot)throw new Error("Media slot receipt mismatch.");
 return {receipt,state:await getProductMediaSlots(actor,r.productId).catch(()=>null)};

}

export async function getProductMediaSlotReceipt(actor:string,input:unknown){
 await staff(actor);const r=productMediaSlotReceiptInput.parse(input);
 const {data,error}=await db.from("store_product_media_slot_receipts").select("result").eq("request_id",r.requestId).eq("actor",actor).eq("product_id",r.productId).maybeSingle();
 fail(error);if(!data)return null;
 const receipt=productMediaSlotReceiptSchema.parse(data.result);
 if(receipt.requestId!==r.requestId||receipt.slot.product_id!==r.productId)throw new Error("Media slot receipt mismatch.");
 return receipt;
}
