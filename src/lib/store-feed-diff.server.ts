/** One reconciliation reader shared by admin UI and MCP. Both sides use the
 * public projections, not private inventory or unfiltered embedded variants.
 * This is a second current read, not an external provider ingestion receipt. */
import {getPublicStoreClient} from "@/lib/store-public-client.server";
import {PUBLIC_PRODUCTS_VIEW,readPublicProductRows,hydratePublicProductChildren} from "@/lib/store-public-catalogue.server";
import {readCompleteFeedRows,completeFeedChildClient} from "@/lib/store-feed-complete.server";
import {loadFeedItems,type FeedItem} from "@/lib/store-feed.server";
import {spacedStoreFeedAvailability} from "@/lib/store-feed-availability";
import {feedTitleMatchesStorefront,storefrontForFeedItem} from "@/lib/store-feed-storefront";
export class FeedDiffError extends Error{
 constructor(public code:"feed_failed"|"read_failed",message:string){super(message);}
}
export async function readFeedDiffProducts(ids:string[]){
  if(!ids.length)return [];
  if(ids.length>5000)throw new Error("feed_diff_source_limit");
  const client=getPublicStoreClient();
  const children=completeFeedChildClient(client);
  const products:Record<string,any>[]=[];
  for(let offset=0;offset<ids.length;offset+=50){
    const batch=ids.slice(offset,offset+50);
    const rows=await readPublicProductRows<Record<string,any>>(columns=>readCompleteFeedRows((from,to)=>client.from(PUBLIC_PRODUCTS_VIEW).select(columns,{count:"exact"}).in("id",batch).order("id").range(from,to),batch.length));
    if(rows.some(p=>!batch.includes(p.id)))throw new Error("feed_diff_parent_mismatch");
    products.push(...await hydratePublicProductChildren(children,rows));
  }
  return products;
}
export function compareFeedRows(items:FeedItem[],products:Record<string,any>[],now=Date.now()){
  const byId=new Map(products.map(p=>[p.id,p]));
  return items.map(it=>{
    const productId=it.itemGroupId.split(":")[0];
    const p=byId.get(productId);
    const storefront=p?storefrontForFeedItem(p as Parameters<typeof storefrontForFeedItem>[0],it.id,now):null;
    const warnings:string[]=[];
    if(!storefront)warnings.push("Public product or exact variant unavailable");
    else{
      if(storefront.itemGroupId!==it.itemGroupId)warnings.push("Package group differs from storefront");
      if(!feedTitleMatchesStorefront(it.title, storefront.title))warnings.push("Title differs from storefront");
      if(storefront.price===null)warnings.push("Storefront price unverified");
      else if(storefront.price!==it.price)warnings.push("Price differs from storefront");
      if(storefront.availability===null)warnings.push("Storefront availability unverified");
      else if(storefront.availability!==it.availability)warnings.push("Availability differs from live stock");
      if(it.availability==="preorder"&&storefront.availabilityDate!==(it.availabilityDate??null))warnings.push("Preorder shipping date differs from storefront");
    }
    if(it.title.length>150)warnings.push("Title > 150 chars (Google max)");
    if(!it.imageLink)warnings.push("Missing image_link");
    const google={title:it.title,price:it.price,availability:it.availability,availabilityDate:it.availabilityDate??null};
    const spaced={...google,availability:spacedStoreFeedAvailability(it.availability)};
    return {id:it.id,storefront,google,meta:spaced,tiktok:spaced,warnings};
  });
}
export async function readFeedDiff(){
  const feed=await loadFeedItems();
  if(feed.error)throw new FeedDiffError("feed_failed","Public catalogue feed is unavailable; no reconciliation was performed.");
  const ids=[...new Set(feed.items.map(i=>i.itemGroupId.split(":")[0]))];
  let products:Record<string,any>[];
  try{products=await readFeedDiffProducts(ids);}
  catch{throw new FeedDiffError("read_failed","Current public catalogue read failed; no reconciliation was performed.");}
  const rows=compareFeedRows(feed.items,products);
  return {rows,skipped:feed.skipped,total:rows.length,skippedCount:feed.skipped.length,coverage:"included_feed_rows_only" as const,mismatches:rows.filter(r=>r.warnings.length>0).length,basis:"current_public_projection_not_provider_receipt" as const};
}
