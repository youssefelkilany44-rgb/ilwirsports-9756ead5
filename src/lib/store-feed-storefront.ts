import {commercialAvailability,commercialOfferPrice,commercialProductExclusion} from "@/lib/store-commercial-feed-policy";
import {verifiedPreorderDate} from "@/lib/store-preorder-date";
type StorefrontVariant = {id?:string;stock?:number|null;available?:number|null;price_cents?:number|null;package_id?:string|null;product_packages?:{code?:string}|null};
type StorefrontProduct = {
  id?:string;title:string;slug?:string|null;price_cents?:number|null;currency?:string|null;
  preorder?:boolean|null;billing_model?:string|null;metadata?:unknown;
  product_variants?:StorefrontVariant[]|null;
};
/** Compare a feed item with its exact currently public variant. No raw stock,
 * no guessed price/currency and no substitution of a missing variant. */
export function storefrontForFeedItem(p:StorefrontProduct,feedItemId:string,now=Date.now()){
  const [productId,variantId,...extra]=feedItemId.split(":");
  if(extra.length||!variantId||(p.id&&p.id!==productId))return null;
  const variant=p.product_variants?.find(v=>v.id===variantId);
  if(!variant)return null;
  const cents=commercialOfferPrice(variant.price_cents,null,p.price_cents);
  const price=!commercialProductExclusion(p)&&cents!==null?((cents/100).toFixed(2)+" "+p.currency):null;
  const stock=typeof variant.available==="number"&&Number.isSafeInteger(variant.available)&&variant.available>=0?variant.available:null;
  const meta=p.metadata&&typeof p.metadata==="object"?p.metadata as Record<string,unknown>:{};
  const availabilityDate=p.preorder===true?verifiedPreorderDate(meta.availability_date,now):null;
  const availability=commercialAvailability(p.preorder===true,stock,availabilityDate??undefined);
  // Group identity is product UUID or product UUID:current package code.
  // A variant with a package id but no resolved public package is unverified.
  const itemGroupId=variant.package_id
    ? (variant.product_packages?.code?productId+":"+variant.product_packages.code:null)
    : productId;
  return {title:p.title,price,stock,availability,availabilityDate,itemGroupId};
}
export function feedTitleMatchesStorefront(feedTitle:string,storefrontTitle:string){
  return feedTitle===storefrontTitle||feedTitle.startsWith(storefrontTitle+" \u00b7 ");
}
