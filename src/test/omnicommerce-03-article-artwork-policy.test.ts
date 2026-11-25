// @vitest-environment node
import {describe,it,expect,vi,beforeEach} from "vitest";
import {articleArtwork} from "@/lib/store/article-artwork";
import {artworkPolicyPatch,articleArtworkPolicySchema} from "@/lib/store/article-artwork-policy";
import {previewArticleArtworkPolicy,confirmArticleArtworkPolicy,getArticleArtworkPolicy} from "@/lib/store/article-artwork-policy.server";
const state=vi.hoisted(()=>({
 actor:"03000000-0000-4000-8000-000000000001",
 id:"03000000-0000-4000-8000-000000000002",
 asset:"03000000-0000-4000-8000-000000000003",
 version:"2026-11-25T00:00:00+00:00",sourceRevision:"source-a",
 row:{} as Record<string,any>,writes:[] as Record<string,any>[],audit:true
}));
vi.mock("@/lib/require-admin.server",()=>({assertAdmin:async(a:string)=>{if(a!==state.actor)throw new Error("denied")}}));
vi.mock("@/lib/admin-audit.server",()=>({recordAdminAuditWithResult:async()=>({ok:state.audit})}));
vi.mock("@/lib/store/article-artwork-source.server",()=>({readLinkedArticleArtwork:async()=>({source:{url:"https://ilwirsports.app/store/approved.jpg",revision:state.sourceRevision,productId:"product-id",slot:"grid",alt:"Approved artwork"},productLink:{slug:"real"}})}));
vi.mock("@/lib/store/media-library.server",()=>({readVerifiedMediaAsset:async(_a:string,id:string)=>({id,mime:"image/png",publicUrl:"https://ilwirsports.app/store/override.png"})}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{from:(table:string)=>{
 if(table!=="articles")throw new Error("unexpected table");
 let patch:Record<string,any>|null=null,expected:string|null=null;
 const q={select:()=>q,eq:(col:string,value:string)=>{if(col==="updated_at")expected=value;return q},update:(value:Record<string,any>)=>{patch=value;return q},maybeSingle:async()=>{
  if(patch){
   if(expected!==state.row.updated_at)return {data:null,error:null};
   state.writes.push(patch);state.row={...state.row,...patch,updated_at:"2026-11-25T00:01:00+00:00"};
  }
  return {data:{...state.row},error:null};
 }};
 return q;
}}}));
beforeEach(()=>{
 vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","omnicommerce-test-only-confirm-key-0123456789");
 state.sourceRevision="source-a";state.audit=true;state.writes=[];
 state.row={id:state.id,slug:"article",hero_url:"/store/original.jpg",metadata:{manual_body_lock:true,existing:"preserve"},product_id:"product-id",updated_at:state.version,status:"published",body_md:"Protected original text",author_name:"Yusuf Hatem"};
});
const request={id:state.id,expected:state.version,mode:"inherit_product_thumbnail" as const};
describe("article artwork revision and policy",()=>{
 it("preserves existing content metadata, rejects manual lock, and never inherits absent public media",()=>{
  expect(artworkPolicyPatch({metadata:{existing:"keep",manual_hero_lock:true},mode:"inherit_product_thumbnail",storedHero:"/store/old.jpg",sourceUrl:"/store/new.jpg"})).toEqual({metadata:{existing:"keep",manual_hero_lock:false,hero_mode:"inherit_product_thumbnail"},hero:"/store/old.jpg"});
  expect(()=>artworkPolicyPatch({metadata:{manual_lock:true},mode:"inherit_product_thumbnail",storedHero:null,sourceUrl:"/store/new.jpg"})).toThrow();
  expect(()=>artworkPolicyPatch({metadata:{},mode:"inherit_product_thumbnail",storedHero:null,sourceUrl:null})).toThrow();
  expect(articleArtwork({hero:"/store/stale.jpg",metadata:{hero_mode:"inherit_product_thumbnail"},productImage:null})).toMatchObject({url:null,mode:"inherit_unavailable"});
  expect(articleArtworkPolicySchema.safeParse({...request,assetId:state.asset}).success).toBe(false);
 });
 it("returns a serializable saved hero and refuses malformed stored values",()=>{
  const input={metadata:{},mode:"inherit_product_thumbnail" as const,storedHero:undefined,sourceUrl:"/store/approved.jpg"};
  expect(artworkPolicyPatch(input).hero).toBeNull();
  expect(artworkPolicyPatch({...input,storedHero:"/store/legacy.jpg"}).hero).toBe("/store/legacy.jpg");
  expect(()=>artworkPolicyPatch({...input,storedHero:{url:"/store/untrusted.jpg"}})).toThrow("malformed");
 });
 it("authorizes admin only and binds the exact source revision before changing only artwork",async()=>{
  await expect(getArticleArtworkPolicy("outsider",state.id)).rejects.toThrow("denied");
  const preview=await previewArticleArtworkPolicy(state.actor,request);
  expect(state.writes).toHaveLength(0);expect(preview.after.hero).toContain("approved.jpg");
  state.sourceRevision="source-b";
  await expect(confirmArticleArtworkPolicy(state.actor,request,preview.token)).rejects.toThrow();
  expect(state.writes).toHaveLength(0);
  const fresh=await previewArticleArtworkPolicy(state.actor,request);
  const result=await confirmArticleArtworkPolicy(state.actor,request,fresh.token);
  expect(result.mode).toBe("inherited");expect(result.source?.revision).toBe("source-b");
  expect(Object.keys(state.writes[0]).sort()).toEqual(["hero_url","metadata"]);
  expect(state.row).toMatchObject({body_md:"Protected original text",author_name:"Yusuf Hatem",status:"published",metadata:{existing:"preserve",manual_body_lock:true}});
  await expect(confirmArticleArtworkPolicy(state.actor,request,fresh.token)).rejects.toThrow("Article changed");
  expect(state.writes).toHaveLength(1);
 });
 it("uses a selected approved asset for override and reports missing audit without claiming rollback",async()=>{
  const d={...request,mode:"editorial_override" as const,assetId:state.asset};
  const p=await previewArticleArtworkPolicy(state.actor,d);
  state.audit=false;
  const result=await confirmArticleArtworkPolicy(state.actor,d,p.token);
  expect(result).toMatchObject({mode:"override",storedHero:"https://ilwirsports.app/store/override.png",auditRecorded:false,manualHeroLock:true});
  expect(state.row.body_md).toBe("Protected original text");
 });
});
