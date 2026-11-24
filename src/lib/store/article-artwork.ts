import {safeThemeMedia} from "./homepage-theme";
/** A legacy stored hero is an editorial choice until explicitly marked inherited.
 * Read-only projection: never write article body, title, publication or lock.
 */
export function articleArtwork(input:{hero:unknown;metadata:Record<string,unknown>;productImage:unknown;productRevision?:string|null}){
 const raster=(v:unknown)=>{
  const safe=safeThemeMedia(v);if(!safe)return null;
  const u=new URL(safe,"https://ilwirsports.app");
  return /\.(?:png|jpe?g|webp|avif|gif)$/i.test(u.pathname)?u.href:null;
 };
 const current=raster(input.hero), product=raster(input.productImage);
 const locked=input.metadata.manual_hero_lock===true || input.metadata.hero_mode==="editorial_override" || input.metadata.manual_lock===true;
 const inherit=!locked&&(input.metadata.hero_mode==="inherit_product_thumbnail"||!input.hero);
 if(inherit&&product)return {url:product,mode:"inherited" as const,sourceRevision:input.productRevision??null};
 return {url:current,mode:locked?"override" as const:current?"stored" as const:"missing" as const,sourceRevision:null};
}
