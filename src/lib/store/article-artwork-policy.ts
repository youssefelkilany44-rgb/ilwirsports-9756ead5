import {z} from "zod";
import {safeThemeMedia} from "./homepage-theme";
export const articleArtworkIdSchema=z.object({id:z.string().uuid()}).strict();
export const articleArtworkPolicySchema=z.object({id:z.string().uuid(),expected:z.string().datetime({offset:true}),mode:z.enum(["inherit_product_thumbnail","editorial_override"]),assetId:z.string().uuid().optional()}).strict().refine(d=>d.mode==="editorial_override"||d.assetId===undefined,"Inheritance does not accept a separate asset");
export type ArticleArtworkPolicy=z.infer<typeof articleArtworkPolicySchema>;
export function publicRasterArtwork(value:unknown){
 const safe=safeThemeMedia(value);if(!safe)return null;
 const u=new URL(safe,"https://ilwirsports.app");
 return /\.(?:png|jpe?g|webp|avif|gif)$/i.test(u.pathname)?u.href:null;
}
export function artworkPolicyPatch(input:{metadata:Record<string,unknown>;mode:ArticleArtworkPolicy["mode"];storedHero:unknown;selectedHero?:unknown;sourceUrl?:unknown}){
 const m={...input.metadata};
 if(input.mode==="inherit_product_thumbnail"){
  if(m.manual_lock===true)throw new Error("Article is manually protected; inheritance is refused.");
  if(!publicRasterArtwork(input.sourceUrl))throw new Error("No approved live product artwork is available.");
  if(input.storedHero!=null&&typeof input.storedHero!=="string")throw new Error("Saved article artwork is malformed. Reload before editing its policy.");
  // Preserve the saved legacy text when enabling inheritance; the public hero
  // still comes from the verified source. Only string/null crosses the wire.
  return {metadata:{...m,hero_mode:input.mode,manual_hero_lock:false},hero:typeof input.storedHero==="string"?input.storedHero:null};
 }
 const hero=publicRasterArtwork(input.selectedHero??input.storedHero);
 if(!hero)throw new Error("Select approved public raster artwork before enabling override.");
 return {metadata:{...m,hero_mode:input.mode,manual_hero_lock:true},hero};
}
