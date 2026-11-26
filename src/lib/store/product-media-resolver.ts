import {readMediaSlotProjection} from "./product-media-slots";
import {safeThemeMedia} from "./homepage-theme";
type Image={url?:unknown;id?:unknown;alt?:unknown;position?:unknown};
type Source={product_kind?:unknown;media_slots?:unknown;product_images?:readonly Image[]|null;thumb_url?:unknown;video_url?:unknown;video_poster_url?:unknown;primary_media?:unknown;metadata?:unknown;updated_at?:unknown};
export function publicMediaUrl(raw:unknown):string|null{return safeThemeMedia(raw);}
export function orderedProductImages(images:readonly Image[]|null|undefined){
 const safe=(Array.isArray(images)?images:[]).flatMap((i,index)=>{
  if(!i||typeof i!=="object")return [];
  const url=publicMediaUrl(i.url);if(!url)return [];
  return [{url,id:typeof i.id==="string"?i.id:undefined,alt:typeof i.alt==="string"?i.alt:null,position:typeof i.position==="number"&&Number.isFinite(i.position)?i.position:0,index}];
 }).sort((a,b)=>a.position-b.position||(a.id&&b.id?a.id.localeCompare(b.id):a.index-b.index));
 const seen=new Set<string>();return safe.filter(i=>{if(seen.has(i.url))return false;seen.add(i.url);return true}).map(({index,...i})=>i);
}
export function resolveProductMedia(p:Source,variantId?:string){
 const slots=readMediaSlotProjection(p.media_slots);const get=(key:string)=>slots.find(x=>x.slot===key);
 const gallery=orderedProductImages(p.product_images);
 const primary=gallery[0]?.url??null;
 const explicitGrid=publicMediaUrl(p.thumb_url);
 const video=publicMediaUrl(p.video_url);
 const explicitPoster=publicMediaUrl(p.video_poster_url);
 const poster=video?(explicitPoster??primary):null;
 // Grid artwork never participates in the PDP or video poster fallback.
 const grid=explicitGrid??primary??poster;
 const social=p.primary_media==="video"&&video?(poster??primary):(primary??poster);
 const variant=variantId?get("variant:"+variantId):undefined;
 const dedicated=get("primary")??(p.product_kind==="digital_download"?get("digital_cover"):undefined);
 const extra=[variant,dedicated].filter((x):x is NonNullable<typeof x>=>!!x);
 const displayGallery=orderedProductImages([...extra.map((x,i)=>({url:x.url,id:x.galleryImageId??x.assetId??undefined,alt:x.alt,position:-2+i})),...gallery]);
 const searchOverride=get("search")?.url??null;
 const socialOverride=get("social")?.url??null;
 return {gallery,displayGallery,primary:dedicated?.url??primary,explicitGrid,grid,video,poster,videoThumbnail:get("video_thumbnail")?.url??poster,variant:variant?.url??null,hover:get("hover")?.url??null,digitalCover:get("digital_cover")?.url??primary,socialOverride,social:socialOverride??social,related:get("related")?.url??grid,cart:get("cart")?.url??variant?.url??primary??poster,searchOverride,search:searchOverride??grid};
}
