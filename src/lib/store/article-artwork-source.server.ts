import {createHash} from "node:crypto";
import {getPublicStoreClient} from "@/lib/store-public-client.server";
import {getPublicArticleProductLink} from "@/lib/article-product-cta";
import {supabaseAdmin} from "@/integrations/supabase/client.server";
import type {SupabaseClient} from "@supabase/supabase-js";
import {canonicalJson} from "./mutation-protocol.server";
import {resolveProductMedia} from "./product-media-resolver";
import {canonicalMediaReference} from "./media-usage";
export async function readLinkedArticleArtwork(productId:string|null|undefined){
 if(!productId)return null;
 const client=getPublicStoreClient();
 const {data:product,error}=await client.from("store_public_products")
  .select("id,slug,title,status,is_active,catalog_visible,preorder,thumb_url,updated_at").eq("id",productId).maybeSingle();
 if(error)throw new Error("Linked public product is unavailable.");
 if(!product)return null;
 const {data:images,error:imageError}=await client.from("store_public_product_images")
  .select("id,url,position,alt").eq("product_id",productId).order("position").order("id");
 if(imageError)throw new Error("Linked public artwork is unavailable.");
 const productLink=getPublicArticleProductLink({...product,product_images:images??[]});
 if(!productLink)return null;
 const url=productLink.image_url;
 if(!url)return {productLink,source:null};
 const media=resolveProductMedia({...product,product_images:images??[]});
 const absolute=(v:string|null)=>v?new URL(v,"https://ilwirsports.app").href:null;
 const gallery=media.gallery.find(i=>absolute(i.url)===url);
 const slot=absolute(media.explicitGrid)===url?"grid" as const:"gallery" as const;
 let assetId:string|null=null,assetSha256:string|null=null;
 // Only resolve an existing exact content-addressed public library URL.
 const canonical=canonicalMediaReference(url),base=process.env.SUPABASE_URL;
 if(canonical&&base&&new URL(canonical).origin===new URL(base).origin){
  const path=new URL(canonical).pathname.match(/^\/storage\/v1\/object\/public\/store-assets\/(library\/([a-f0-9]{64})\.(?:jpg|png|webp|gif))$/);
  if(path){
   const {data:asset,error}=await (supabaseAdmin as unknown as SupabaseClient).from("store_media_assets").select("id,sha256,path,alt").eq("path",path[1]).eq("sha256",path[2]).maybeSingle();
   if(!error&&asset){assetId=String(asset.id);assetSha256=String(asset.sha256);}
  }
 }
 const alt=gallery?.alt?.trim()||productLink.title;
 const identity={productId:product.id,productUpdatedAt:product.updated_at,slot,url,galleryImageId:gallery?.id??null,assetId,assetSha256,alt};
 const revision=createHash("sha256").update(canonicalJson(identity)).digest("hex");
 return {productLink,source:{...identity,revision}};
}
