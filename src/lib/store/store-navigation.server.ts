import {readLiveVisualPage} from "./visual-page.server";
import {getPublicStoreClient} from "@/lib/store-public-client.server";
import {PUBLIC_PRODUCTS_VIEW,readPublicProductRows} from "@/lib/store-public-catalogue.server";
import {readVisualArticles} from "./visual-articles.server";
import {readVisualCollections} from "./collection-release.server";
import {emptyNavigation,filterStoreNavigation,navigationLinks,navigationTarget,projectStoreNavigation,STORE_NAVIGATION_SLUG} from "./store-navigation";
export async function readReleasedStoreNavigation(){
 // Missing migration, missing release and malformed documents all degrade to
 // the existing app chrome. Never query a private working copy.
 try{
  const page=await readLiveVisualPage(STORE_NAVIGATION_SLUG);
  if(!page||page.kind!=="landing")return {revision:null,navigation:emptyNavigation()};
  const nav=projectStoreNavigation(page.document);
  const links=navigationLinks(nav),eligible=new Set<string>();
  const targets=links.flatMap(l=>{const t=navigationTarget(l.href);return t?[{...t,href:l.href}]:[]});
  const slugs=(kind:string)=>[...new Set(targets.filter(t=>t.kind===kind).map(t=>t.slug))];
  for(const t of targets)if(t.kind==="static")eligible.add(t.href);
  const productSlugs=slugs("product"),articleSlugs=slugs("blog"),collectionSlugs=slugs("collections");
  const [products,articles,collections,pages]=await Promise.all([
   productSlugs.length?Promise.resolve().then(()=>readPublicProductRows<Record<string,any>>(cols=>getPublicStoreClient().from(PUBLIC_PRODUCTS_VIEW).select(cols).in("slug",productSlugs))).catch(()=>[]):Promise.resolve([]),
   articleSlugs.length?readVisualArticles(articleSlugs,false).catch(()=>[]):Promise.resolve([]),
   collectionSlugs.length?readVisualCollections({slugs:collectionSlugs,latest:false}).catch(()=>[]):Promise.resolve([]),
   Promise.all(slugs("pages").map(s=>readLiveVisualPage(s).catch(()=>null))),
  ]);
  products.forEach(p=>eligible.add("/product/"+p.slug));articles.forEach(p=>eligible.add("/blog/"+p.slug));
  collections.forEach(p=>eligible.add("/collections/"+p.slug));pages.forEach(p=>{if(p)eligible.add("/pages/"+p.slug)});
  // A navigation edit or unpublish while targets were being checked must not
  // accidentally resurrect the previous release.
  const current=await readLiveVisualPage(STORE_NAVIGATION_SLUG);
  if(!current||current.revision!==page.revision)return {revision:null,navigation:emptyNavigation()};
  return {revision:page.revision,navigation:filterStoreNavigation(nav,eligible)};
 }catch{return {revision:null,navigation:emptyNavigation()};}
}
