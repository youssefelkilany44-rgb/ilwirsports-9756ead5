import type {ProjectedMediaSlot} from "./product-media-slots";
import {readMediaSlotProjection} from "./product-media-slots";
import {resolveProductMedia,publicMediaUrl} from "./product-media-resolver";
type CartRow={variant_id?:string|null;product_variants?:{id?:string|null;products?:{id?:string|null;media_slots?:unknown}|null}|null};
const isUuid=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
export function cartMediaProductIds(rows:readonly CartRow[]){
 return [...new Set(rows.map(r=>r.product_variants?.products?.id).filter(isUuid))];
}
/** Decorate only the caller-owned lines. No inventory, pricing, quantity or
 * entitlement values are supplied by the media reader. Unpublished products
 * remain in the bag with their existing safe fallback artwork. */
export function attachCartMedia<T extends CartRow>(rows:readonly T[],slots:ReadonlyMap<string,ProjectedMediaSlot[]>):T[]{
 return rows.map(row=>{
  const variant=row.product_variants,p=variant?.products;
  if(!variant||!p||!p.id)return row;
  const media_slots=readMediaSlotProjection(slots.get(p.id)).filter(s=>s.slot==="cart"||s.slot==="variant:"+(row.variant_id??variant.id));
  return {...row,product_variants:{...variant,products:{...p,media_slots}}};
 });
}
export function cartArtwork(product:Parameters<typeof resolveProductMedia>[0]|null|undefined,variantId:string|null|undefined,fallback?:unknown){
 return resolveProductMedia(product??{},variantId??undefined).cart??publicMediaUrl(fallback);
}
