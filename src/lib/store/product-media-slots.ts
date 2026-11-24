import {z} from "zod";
import {safeThemeMedia} from "./homepage-theme";
export const productMediaSlotNames=["search","primary","video_thumbnail","hover","related","cart","digital_cover","social"] as const;
export const productMediaSlotKey=z.union([z.enum(productMediaSlotNames),z.string().regex(/^variant:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/)]);
export const productMediaSlotIdSchema=z.object({productId:z.string().uuid()}).strict();
export const productMediaSlotRequest=z.object({productId:z.string().uuid(),slot:productMediaSlotKey,expected:z.number().int().min(0).max(2147483646),requestId:z.string().uuid(),assetId:z.string().uuid().nullable(),galleryImageId:z.string().uuid().nullable(),sourceKey:z.string().max(2048).nullable().optional()}).strict().refine(d=>!(d.assetId&&d.galleryImageId),"Select exactly one source or clear the slot");
export type ProductMediaSlotRequest=z.infer<typeof productMediaSlotRequest>;
export const projectedMediaSlotSchema=z.object({slot:productMediaSlotKey,url:z.string().max(2048),alt:z.string().max(300).nullable(),version:z.number().int().positive(),assetId:z.string().uuid().nullable(),galleryImageId:z.string().uuid().nullable()}).strict().refine(x=>!!safeThemeMedia(x.url)&&/\.(?:jpe?g|png|webp|gif|avif)$/i.test(new URL(x.url,"https://ilwirsports.app").pathname)&&Number(!!x.assetId)+Number(!!x.galleryImageId)===1);
export type ProjectedMediaSlot=z.infer<typeof projectedMediaSlotSchema>;
export function readMediaSlotProjection(input:unknown):ProjectedMediaSlot[]{
 if(!Array.isArray(input))return [];
 const seen=new Set<string>(),out:ProjectedMediaSlot[]=[];
 for(const item of input.slice(0,500)){const d=projectedMediaSlotSchema.safeParse(item);if(d.success&&!seen.has(d.data.slot)){seen.add(d.data.slot);out.push(d.data);}}
 return out;
}
export function slotAssetPath(value:unknown):string|null{
 return typeof value==="string"&&/^library\/[a-f0-9]{64}\.(?:jpg|png|webp|gif)$/.test(value)?value:null;
}
export function projectMediaSlotRow(row:Record<string,unknown>,storageBase:string|undefined):ProjectedMediaSlot|null{
 let url:string|null=null;
 const path=slotAssetPath(row.asset_path);
 if(path&&row.asset_id&&storageBase){
  try{const base=new URL(storageBase);if(base.protocol==="https:"&&!base.username&&!base.password)url=base.origin+"/storage/v1/object/public/store-assets/"+path;}catch{/* no trusted storage origin */}
 }else if(row.gallery_image_id)url=safeThemeMedia(row.gallery_url);
 if(!url)return null;
 const d=projectedMediaSlotSchema.safeParse({slot:row.slot_key,url,alt:typeof row.alt==="string"?row.alt.slice(0,300):null,version:row.version,assetId:row.asset_id??null,galleryImageId:row.gallery_image_id??null});
 return d.success?d.data:null;
}

export const productMediaSlotReceiptInput=z.object({productId:z.string().uuid(),requestId:z.string().uuid()}).strict();
export const productMediaSlotReceiptSchema=z.object({requestId:z.string().uuid(),slot:z.object({
 id:z.string().uuid(),product_id:z.string().uuid(),slot_key:productMediaSlotKey,variant_id:z.string().uuid().nullable(),asset_id:z.string().uuid().nullable(),gallery_image_id:z.string().uuid().nullable(),asset_path:z.string().nullable(),version:z.number().int().positive(),updated_at:z.string().datetime({offset:true})
}).strict()}).strict().superRefine((v,ctx)=>{
 const s=v.slot;
 if((s.asset_id!==null&&s.gallery_image_id!==null)||(s.asset_id!==null)!==(s.asset_path!==null)||(s.asset_path!==null&&!slotAssetPath(s.asset_path))||(s.variant_id?s.slot_key!=="variant:"+s.variant_id:s.slot_key.startsWith("variant:")))ctx.addIssue({code:"custom",message:"Invalid slot receipt"});
});
export type ProductMediaSlotReceipt=z.infer<typeof productMediaSlotReceiptSchema>;
