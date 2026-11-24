import {supabaseAdmin} from "@/integrations/supabase/client.server";
import {assertAdmin} from "@/lib/require-admin.server";
import {recordAdminAuditWithResult} from "@/lib/admin-audit.server";
import {readLinkedArticleArtwork} from "./article-artwork-source.server";
import {articleArtwork} from "./article-artwork";
import {articleArtworkPolicySchema,artworkPolicyPatch,publicRasterArtwork} from "./article-artwork-policy";
import {canonicalJson} from "./mutation-protocol.server";
import {issueConfirmToken,verifyConfirmToken,fingerprintConfirmState} from "@/lib/mcp/tools/_confirm-token";
import {readVerifiedMediaAsset} from "./media-library.server";
const TOOL="store_article_artwork_policy";
async function row(id:string){
 const {data,error}=await supabaseAdmin.from("articles").select("id,slug,hero_url,metadata,product_id,updated_at,status").eq("id",id).maybeSingle();
 if(error||!data)throw new Error("Article artwork record unavailable.");
 return data;
}
const object=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
async function projection(a:Awaited<ReturnType<typeof row>>){
 const linked=await readLinkedArticleArtwork(a.product_id).catch(()=>null);
 const source=linked?.source??null;
 const m=object(a.metadata);
 const artwork=articleArtwork({hero:a.hero_url,metadata:m,productImage:source?.url,productRevision:source?.revision});
 return {id:a.id,slug:a.slug,version:a.updated_at,status:a.status,storedHero:publicRasterArtwork(a.hero_url),mode:artwork.mode,displayHero:artwork.url,source,manualLock:m.manual_lock===true,manualHeroLock:m.manual_hero_lock===true};
}
export async function getArticleArtworkPolicy(actor:string,id:string){await assertAdmin(actor);return projection(await row(id));}
async function plan(actor:string,input:unknown){
 await assertAdmin(actor);
 const d=articleArtworkPolicySchema.parse(input),a=await row(d.id);
 if(a.updated_at!==d.expected)throw new Error("Article changed. Reload artwork policy before retrying.");
 const current=await projection(a);
 let selectedHero:string|undefined;
 if(d.assetId){
  const asset=await readVerifiedMediaAsset(actor,d.assetId);
  if(!asset.mime.startsWith("image/")||!publicRasterArtwork(asset.publicUrl))throw new Error("Choose a verified public raster image.");
  selectedHero=asset.publicUrl;
 }
 const patch=artworkPolicyPatch({metadata:object(a.metadata),mode:d.mode,storedHero:a.hero_url,selectedHero,sourceUrl:current.source?.url});
 return {d,a,current,patch,selectedHero};
}
const fingerprint=(p:Awaited<ReturnType<typeof plan>>)=>fingerprintConfirmState(canonicalJson({request:p.d,sourceRevision:p.current.source?.revision??null,hero:p.patch.hero,metadata:p.patch.metadata}));
export async function previewArticleArtworkPolicy(actor:string,input:unknown){
 const p=await plan(actor,input);
 return {request:p.d,before:p.current,after:{mode:p.d.mode,hero:p.d.mode==="inherit_product_thumbnail"?p.current.source?.url:p.patch.hero},token:issueConfirmToken({actorId:actor,tool:TOOL,target:p.d.id,fingerprint:fingerprint(p)})};
}
export async function confirmArticleArtworkPolicy(actor:string,input:unknown,token:string){
 const p=await plan(actor,input);
 const verified=verifyConfirmToken({token,actorId:actor,tool:TOOL,target:p.d.id,fingerprint:fingerprint(p)});
 if(!verified.ok)throw new Error("Artwork preview expired or changed. Preview again.");
 // Only the artwork fields are updated; never body, title, author, status or publication time.
 const {data,error}=await supabaseAdmin.from("articles").update({metadata:p.patch.metadata as never,hero_url:p.patch.hero as string|null})
  .eq("id",p.d.id).eq("updated_at",p.d.expected).select("id,slug,hero_url,metadata,product_id,updated_at,status").maybeSingle();
 if(error||!data)throw new Error("Article changed or artwork save was unavailable. Reload before retrying.");
 const audit=await recordAdminAuditWithResult({actorId:actor,action:"article.artwork.policy",resourceType:"articles",resourceId:p.d.id,metadata:{previousMode:p.current.mode,newMode:p.d.mode,sourceRevision:p.current.source?.revision??null,assetId:p.d.assetId??null}});
 return {...await projection(data),auditRecorded:audit.ok};
}
