/** Signed-in reading authority. Does not issue a download ticket or mutate quota.
 * Bytes are private, PDF only, bounded, and the same entitlement/asset is
 * verified again after storage I/O. Client receives no object key or signed URL.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { checkRateLimit } from "@/lib/rate-limit.server";
import { DIGITAL_BUCKET } from "@/lib/store/digital-delivery.server";
import { PRIVATE_DOWNLOAD_HEADERS } from "@/lib/store/digital-download-proxy.server";
import { READER_MAX_BYTES, isReaderPdf } from "@/lib/store/library-reader";

type ReadAsset = { id:string; storage_path:string; version:number; bytes:number; mime:string };
function refuse(status:number,reason:string) {
  return Response.json({error:reason},{status,headers:PRIVATE_DOWNLOAD_HEADERS});
}
async function resolveAsset(entitlementId:string,userId:string):Promise<ReadAsset|null> {
  const db=supabaseAdmin as any;
  const {data:ent,error:entError}=await db.from("product_entitlements")
    .select("id,product_id,user_id,status").eq("id",entitlementId)
    .eq("user_id",userId).eq("status","active").maybeSingle();
  if(entError||!ent||ent.id!==entitlementId||ent.user_id!==userId||ent.status!=="active")return null;
  const {data:asset,error}=await db.from("product_digital_assets")
    .select("id,storage_path,version,bytes,mime").eq("product_id",ent.product_id)
    .eq("is_current",true).maybeSingle();
  if(error||!asset||typeof asset.id!=="string"||typeof asset.storage_path!=="string"||
    asset.storage_path.length<1||asset.storage_path.length>500||!Number.isSafeInteger(asset.version)||
    asset.version<1||asset.mime!=="application/pdf"||!Number.isSafeInteger(asset.bytes)||
    asset.bytes<5||asset.bytes>READER_MAX_BYTES)return null;
  return {id:asset.id,storage_path:asset.storage_path,version:asset.version,bytes:asset.bytes,mime:asset.mime};
}
export async function readPrivateLibraryPdf(entitlementId:string,userId:string|null):Promise<Response> {
  if(!userId)return refuse(401,"unauthenticated");
  if(!checkRateLimit("library-read:"+userId,{limit:12,windowMs:60_000}).ok)return refuse(429,"try_later");
  try {
    const asset=await resolveAsset(entitlementId,userId);
    if(!asset)return refuse(404,"not_found");
    const {data,error}=await supabaseAdmin.storage.from(DIGITAL_BUCKET).download(asset.storage_path);
    if(error||!(data instanceof Blob)||data.size!==asset.bytes)return refuse(404,"asset_unavailable");
    // Check actual file signature, not only uploaded MIME/filename.
    if(!isReaderPdf(new Uint8Array(await data.slice(0,5).arrayBuffer())))return refuse(404,"asset_unavailable");
    const current=await resolveAsset(entitlementId,userId);
    if(!current||JSON.stringify(current)!==JSON.stringify(asset))return refuse(404,"not_found");
    // Attachment semantics prevent an accidental browser navigation to active
    // content. The controlled reader fetches bytes and renders pages on canvas.
    return new Response(data.stream(),{status:200,headers:{
      ...PRIVATE_DOWNLOAD_HEADERS,
      "Content-Type":"application/pdf",
      "Content-Length":String(data.size),
      "Content-Disposition":"attachment; filename=\"ILWIR-reader.pdf\"",
    }});
  }catch{return refuse(503,"reader_unavailable");}
}
