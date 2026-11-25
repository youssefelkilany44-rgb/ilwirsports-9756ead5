import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { artworkMime, artworkPath } from "./merchant-artwork";

const MAX_BYTES = 2 * 1024 * 1024;
const BUCKET = "store-assets";

async function authorize(context: {userId: string}) {
 const {assertStaff,STORE_WRITE_ROLES}=await import("@/lib/staff-guard.server");
 await assertStaff(context.userId,STORE_WRITE_ROLES);
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
 return supabaseAdmin.storage.from(BUCKET);
}

/** Only explicitly public, licensed artwork. Never accepts private files, SVG or HTML.
 * Bounded inline upload keeps unvalidated bytes out of the public bucket. */
export const uploadMerchantArtwork=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .inputValidator((d:unknown)=>z.object({base64:z.string().max(Math.ceil(MAX_BYTES/3)*4).regex(/^[A-Za-z0-9+/]+={0,2}$/),public_artwork:z.literal(true)}).strict().parse(d))
 .handler(async({data,context})=>{
  const bucket=await authorize(context);
  const raw=atob(data.base64);
  if(raw.length<12||raw.length>MAX_BYTES)throw new Error("Artwork must be a nonempty image of at most 2 MB.");
  const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
  const mime=artworkMime(bytes);
  if(!mime)throw new Error("Use a JPEG, PNG or WebP image.");
  const ext=mime==="image/jpeg"?"jpg":mime.slice(6);
  const digest=await crypto.subtle.digest("SHA-256",bytes);
  const sha256=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
  const path="merchant-artwork/"+sha256+"."+ext;
  const {error}=await bucket.upload(path,bytes,{contentType:mime,upsert:false,cacheControl:"31536000"});
  // A duplicate, including a concurrent identical upload, is safe only after
  // byte-level read-back. Never overwrite an existing immutable artwork key.
  const {data:info,error:checkError}=await bucket.info(path);
  if(checkError||!info||info.size!==bytes.length)throw new Error("Storage verification failed; no product reference was changed.");
  const {data:stored,error:readError}=await bucket.download(path);
  if(readError||!stored||stored.size!==bytes.length)throw new Error("Artwork read-back failed.");
  const storedDigest=await crypto.subtle.digest("SHA-256",await stored.arrayBuffer());
  const storedHash=Array.from(new Uint8Array(storedDigest),b=>b.toString(16).padStart(2,"0")).join("");
  if(storedHash!==sha256)throw new Error("Artwork checksum mismatch; no product reference was changed.");
  return {path,publicUrl:bucket.getPublicUrl(path).data.publicUrl,bytes:bytes.length,mime,sha256,deduplicated:!!error};
 });

/** Bounded search of the dedicated public-artwork folder, not the private digital bucket. */
export const listMerchantArtwork=createServerFn({method:"GET"})
 .middleware([requireSupabaseAuth])
 .inputValidator((d:unknown)=>z.object({offset:z.number().int().min(0).max(10000).default(0)}).strict().parse(d))
 .handler(async({data,context})=>{
  const bucket=await authorize(context);
  const {data:rows,error}=await bucket.list("merchant-artwork",{limit:51,offset:data.offset,sortBy:{column:"created_at",order:"desc"}});
  if(error)throw new Error("Could not load merchant artwork.");
  const items=(rows??[]).slice(0,50).flatMap(row=>{
   const path=artworkPath("merchant-artwork/"+row.name);
   if(!path||!row.id)return [];
   return [{path,publicUrl:bucket.getPublicUrl(path).data.publicUrl}];
  });
  return {items,nextOffset:(rows?.length??0)>50?data.offset+50:null};
 });
