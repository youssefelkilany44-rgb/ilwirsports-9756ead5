import {z} from "zod";
import {pageSlug} from "./visual-page";
import {safeThemeMedia} from "./homepage-theme";
export const collectionSlugSchema=pageSlug;
export const collectionPageInput=z.object({slug:collectionSlugSchema,offset:z.number().int().min(0).max(10000).default(0)}).strict();
export const collectionSourceInput=z.object({slugs:z.array(collectionSlugSchema).max(100),latest:z.boolean()}).strict();
export type PublicCollection={id:string;slug:string;title:string;subtitle:string|null;image:string|null;sort:number;latest?:boolean};
const rowSchema=z.object({id:z.string().uuid(),slug:collectionSlugSchema,title:z.string().trim().min(1).max(160),subtitle:z.string().max(500).nullable().optional(),hero_url:z.string().max(2048).nullable().optional(),sort:z.number().int().default(0),status:z.literal("published"),draft_of:z.string().uuid().nullable().optional(),publish_at:z.string().nullable().optional()});
function releasedRow(row:unknown,now:number){
 const parsed=rowSchema.safeParse(row);
 if(!parsed.success)return null;
 const c=parsed.data;
 if(c.draft_of||/^qa(-|$)/.test(c.slug)||/^\s*(?:\[qa\]|qa\s+test\b)/i.test(c.title)||c.publish_at&&(!Number.isFinite(Date.parse(c.publish_at))||Date.parse(c.publish_at)>now))return null;
 return c;
}
/** A release may present only collection metadata in the approved active version,
 * intersected with still-published live collection identity. Never revive snapshot
 * products, current draft metadata, archived rows, or a previous release. */
export function projectReleasedCollections(snapshot:unknown,current:unknown[],now=Date.now()):PublicCollection[]{
 const rows=snapshot&&typeof snapshot==="object"?(snapshot as {collections?:unknown}).collections:null;
 if(!Array.isArray(rows))return [];
 const currentKeys=new Set(current.flatMap(r=>{const c=releasedRow(r,now);return c?[c.id+":"+c.slug]:[]}));
 const seen=new Set<string>(),out:PublicCollection[]=[];
 for(const row of rows){
  const c=releasedRow(row,now);
  if(!c||!currentKeys.has(c.id+":"+c.slug)||seen.has(c.slug))continue;
  seen.add(c.slug);
  const image=safeThemeMedia(c.hero_url);
  out.push({id:c.id,slug:c.slug,title:c.title,subtitle:c.subtitle??null,image:image&&/\.(?:png|jpe?g|webp|avif|gif)$/i.test(new URL(image,"https://ilwirsports.app").pathname)?image:null,sort:c.sort});
 }
 return out.sort((a,b)=>a.sort-b.sort||a.slug.localeCompare(b.slug));
}
export function selectReleasedCollections(rows:PublicCollection[],slugs:string[],latest:boolean){
 const recent=latest?rows.slice(0,12):[],ids=new Set(recent.map(c=>c.id));
 return [...new Map([...recent,...rows.filter(c=>slugs.includes(c.slug))].map(c=>[c.id,{...c,latest:ids.has(c.id)}])).values()];
}
