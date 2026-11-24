import {readMediaSlotProjection} from "./product-media-slots";
import {safeThemeMedia} from "./homepage-theme";
type Image={url?:unknown;id?:unknown;alt?:unknown;position?:unknown};
type Source={product_kind?:unknown;media_slots?:unknown;product_images?:readonly Image[]|null;thumb_url?:unknown;video_url?:unknown;video_poster_url?:unknown;primary_media?:unknown;metadata?:unknown;updated_at?:unknown};
export function publicMediaUrl(raw:unknown):string|null{return safeThemeMedia(raw);}
export function orderedProductImages(images:readonly Image[]|null|undefined){
 const safe=(images??[]).flatMap((i,index)=>{
  const url=publicMediaUrl(i.url);if(!url)return [];
  return [{url,id:typeof i.id==="string"?i.id:undefined,alt:typeof i.alt==="string"?i.alt:null,position:typeof i.position==="number"&&Number.isFinite(i.position)?i.position:0,index}];
 }).sort((a,b)=>a.position-b.position||(a.id&&b.id?a.id.localeCompare(b.id):a.index-b.index));
 const seen=new Set<string>();return safe.filter(i=>{if(seen.has(i.url))return false;seen.add(i.url);return true}).map(({index,...i})=>i);
}
export function resolveProductMedia(p:Source,variantId?:string){
 const slots=readMediaSlotProjection(p.media_slots);
 const get=(key:string)=>slots.find(s=>s.slot===key);
 const variantSlot=variantId?get('variant:'+variantId):undefined;
 const variant=variantSlot?.url??null;
 const gallery=orderedProductImages(p.product_images);
 const primary=gallery[0]?.url??null;
 const dedicatedPrimary=get('primary');
 const digital=p.product_kind==='digital_download'?get('digital_cover'):undefined;
 const hero=dedicatedPrimary??digital;
 const extra=[hero,variantSlot].filter((x):x is NonNullable<typeof x>=>!!x);
 const displayGallery=orderedProductImages([...extra.map((x,i)=>({url:x.url,id:x.galleryImageId??x.assetId??undefined,alt:x.alt,position:i-2})),...gallery]);
 const explicitGrid=publicMediaUrl(p.thumb_url);
 const video=publicMediaUrl(p.video_url);
 const explicitPoster=publicMediaUrl(p.video_poster_url);
 const poster=video?(explicitPoster??primary):null;
 // Grid artwork never participates in the PDP or video poster fallback.
 const grid=explicitGrid??primary??poster;
 const legacySocial=p.primary_media==="video"&&video?(poster??primary):(primary??poster);
 return {gallery,displayGallery,primary:dedicatedPrimary?.url??primary,explicitGrid,grid,video,poster,videoThumbnail:get('video_thumbnail')?.url??poster,variant,hover:get('hover')?.url??null,digitalCover:get('digital_cover')?.url??primary,social:get('social')?.url??legacySocial,related:get('related')?.url??grid,cart:get('cart')?.url??variant??primary??poster,search:get('search')?.url??grid};
}
