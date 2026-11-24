// @vitest-environment node
import {describe,it,expect,vi,beforeEach} from "vitest";
import {defaultStoreNavigation,STORE_NAVIGATION_SLUG,navigationLinks} from "@/lib/store/store-navigation";
import {newNode,type VisualDocument} from "@/lib/store/visual-page";
import {readReleasedStoreNavigation} from "@/lib/store/store-navigation.server";
const state=vi.hoisted(()=>({document:null as VisualDocument|null,revision:1,reads:0,change:false}));
vi.mock("@/lib/store/visual-page.server",()=>({readLiveVisualPage:async(slug:string)=>{
 if(slug===STORE_NAVIGATION_SLUG){state.reads++;return state.document?{slug,kind:"landing",document:state.document,revision:state.revision+(state.change&&state.reads>1?1:0)}:null;}
 return slug==="published-page"?{slug,kind:"landing",document:{},revision:1}:null;
}}));
vi.mock("@/lib/store-public-client.server",()=>({getPublicStoreClient:()=>({from:()=>({select:()=>({in:()=>Promise.resolve({data:[{slug:"published-product"}],error:null})})})})}));
vi.mock("@/lib/store-public-catalogue.server",()=>({PUBLIC_PRODUCTS_VIEW:"store_public_products",readPublicProductRows:async(fn:Function)=>(await fn("slug")).data}));
vi.mock("@/lib/store/visual-articles.server",()=>({readVisualArticles:async()=>[{slug:"published-article"}]}));
vi.mock("@/lib/store/collection-release.server",()=>({readVisualCollections:async()=>[{slug:"published-collection"}]}));
beforeEach(()=>{state.document=defaultStoreNavigation();state.revision=3;state.reads=0;state.change=false;});
function add(label:string,href:string){const d=state.document!,n=newNode("button",d.nodes[0].id);n.settings.label=label;n.settings.href=href;d.nodes.push(n);}
describe("released navigation authority",()=>{
 it("returns no navigation without a released document",async()=>{state.document=null;expect(await readReleasedStoreNavigation()).toEqual({revision:null,navigation:{header:[],footer:[]}});});
 it("filters dynamic links to published and released targets",async()=>{
  for(const kind of ["product","pages","collections","blog"]){add("Public "+kind,"/"+kind+"/published-"+({product:"product",pages:"page",collections:"collection",blog:"article"}[kind]!));add("Draft "+kind,"/"+kind+"/draft");}
  const result=await readReleasedStoreNavigation();
  expect(result.revision).toBe(3);expect(navigationLinks(result.navigation)).toHaveLength(8);
  expect(JSON.stringify(result)).not.toContain("/draft");
 });
 it("fails closed if navigation revision changes during target checks",async()=>{
  state.change=true;expect(await readReleasedStoreNavigation()).toEqual({revision:null,navigation:{header:[],footer:[]}});
 });
});
