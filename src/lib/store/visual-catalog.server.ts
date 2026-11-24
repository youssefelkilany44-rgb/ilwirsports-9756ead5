import {getPublicStoreClient} from "@/lib/store-public-client.server";
import {PUBLIC_PRODUCTS_VIEW,readPublicProductRows,hydratePublicProductChildren} from "@/lib/store-public-catalogue.server";
import {resolveProductMedia} from "./product-media-resolver";
import type {VisualCatalogItem} from "@/components/store/VisualPageRenderer";
export async function readVisualCatalog(slugs:string[],latest:boolean):Promise<VisualCatalogItem[]>{
 const client=getPublicStoreClient();
 const rows=await Promise.all([
  slugs.length?readPublicProductRows<Record<string,any>>(columns=>client.from(PUBLIC_PRODUCTS_VIEW).select(columns).in("slug",slugs).limit(100)):Promise.resolve([]),
  latest?readPublicProductRows<Record<string,any>>(columns=>client.from(PUBLIC_PRODUCTS_VIEW).select(columns).order("created_at",{ascending:false}).limit(12)):Promise.resolve([]),
 ]);
 const recentIds=new Set(rows[1].map(p=>p.id));
 const unique=[...new Map([...rows[1],...rows[0]].map(p=>[p.id,p])).values()];
 const products=await hydratePublicProductChildren(client,unique);
 return products.map(p=>({slug:String(p.slug),title:String(p.title),image:resolveProductMedia(p).grid,latest:recentIds.has(p.id)}));
}
