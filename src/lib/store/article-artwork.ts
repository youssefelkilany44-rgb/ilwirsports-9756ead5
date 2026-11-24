import {publicRasterArtwork} from "./article-artwork-policy";
/** A legacy stored hero is an editorial choice until explicitly marked inherited.
 * Read-only projection: never write article body, title, publication or lock.
 */
export function articleArtwork(input:{hero:unknown;metadata:Record<string,unknown>;productImage:unknown;productRevision?:string|null}){
 const current=publicRasterArtwork(input.hero),product=publicRasterArtwork(input.productImage);
 const locked=input.metadata.manual_hero_lock===true || input.metadata.hero_mode==="editorial_override" || input.metadata.manual_lock===true;
 const inherit=!locked&&(input.metadata.hero_mode==="inherit_product_thumbnail"||!input.hero);
 if(inherit&&product)return {url:product,mode:"inherited" as const,sourceRevision:input.productRevision??null};
 if(inherit&&input.metadata.hero_mode==="inherit_product_thumbnail")return {url:null,mode:"inherit_unavailable" as const,sourceRevision:null};
 return {url:current,mode:locked?"override" as const:current?"stored" as const:"missing" as const,sourceRevision:null};
}
