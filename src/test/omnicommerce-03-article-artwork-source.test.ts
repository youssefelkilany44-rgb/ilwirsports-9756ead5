// @vitest-environment node
import {describe,it,expect,vi,beforeEach} from "vitest";
import {readLinkedArticleArtwork} from "@/lib/store/article-artwork-source.server";
const state=vi.hoisted(()=>({
 product:{id:"03000000-0000-4000-8000-000000000001",slug:"real",title:"Real product",status:"published",is_active:true,catalog_visible:true,preorder:false,thumb_url:null as string|null,updated_at:"2026-11-25T00:00:00Z"},
 images:[{id:"gallery-a",url:"/store/a.jpg",position:0,alt:"A"},{id:"gallery-b",url:"/store/b.jpg",position:1,alt:"B"}],asset:null as null|{id:string;sha256:string;path:string;alt:string}
}));
vi.mock("@/lib/store-public-client.server",()=>({getPublicStoreClient:()=>({from:(table:string)=>{
 const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:state.product,error:null}),order:()=>q,then:(resolve:(v:unknown)=>unknown)=>resolve({data:state.images,error:null})};
 if(!["store_public_products","store_public_product_images"].includes(table))throw new Error("unexpected public source");
 return q;
}})}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{from:(table:string)=>{
 if(table!=="store_media_assets")throw new Error("unexpected asset source");
 const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:state.asset,error:null})};return q;
}}}));
beforeEach(()=>{state.product.status="published";state.product.slug="real";state.product.thumb_url=null;state.images=[{id:"gallery-a",url:"/store/a.jpg",position:0,alt:"A"},{id:"gallery-b",url:"/store/b.jpg",position:1,alt:"B"}];state.asset=null;vi.stubEnv("SUPABASE_URL","https://example.supabase.co");});
describe("actual linked artwork identity",()=>{
 it("derives source revision from selected gallery row, not merely product timestamp",async()=>{
  const first=await readLinkedArticleArtwork(state.product.id);
  expect(first?.source).toMatchObject({url:"https://ilwirsports.app/store/a.jpg",galleryImageId:"gallery-a",slot:"gallery",assetId:null,alt:"A"});
  state.images[0].position=2;
  const next=await readLinkedArticleArtwork(state.product.id);
  expect(next?.source).toMatchObject({galleryImageId:"gallery-b",alt:"B"});
  expect(next?.source?.revision).not.toBe(first?.source?.revision);
 });
 it("uses the exact registered library ID for a dedicated grid reference and excludes ineligible product rows",async()=>{
  const sha="a".repeat(64),path="library/"+sha+".png";
  state.product.thumb_url="https://example.supabase.co/storage/v1/object/public/store-assets/"+path;
  state.asset={id:"asset-1",sha256:sha,path,alt:"Approved cover"};
  const next=await readLinkedArticleArtwork(state.product.id);
  expect(next?.source).toMatchObject({assetId:"asset-1",assetSha256:sha,slot:"grid",galleryImageId:null});
  state.product.status="draft";expect(await readLinkedArticleArtwork(state.product.id)).toBeNull();
  state.product.status="published";state.product.slug="qa-free-dua-card";expect(await readLinkedArticleArtwork(state.product.id)).toBeNull();
 });
});
