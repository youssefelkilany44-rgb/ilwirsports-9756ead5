import {projectMediaSlotRow,readMediaSlotProjection,type ProjectedMediaSlot} from "./product-media-slots";
type PublicClient={from:(table:string)=>any};
export async function readPublicMediaSlots(client:PublicClient,ids:string[]){
 const map=new Map<string,ProjectedMediaSlot[]>();
 if(!ids.length)return map;
 // Optional new projection must not take the legacy catalogue down before migration.
 // Any other read failure is logged; fallback artwork stays unchanged.
 try{
  for(let i=0;i<ids.length;i+=20){
   const batch=ids.slice(i,i+20);
   for(let offset=0;offset<10000;offset+=250){
    const {data,error}=await client.from("store_public_product_media_slots").select("product_id,slot_key,variant_id,asset_id,gallery_image_id,asset_path,gallery_url,alt,version").in("product_id",batch).order("product_id").order("slot_key").range(offset,offset+249);
    if(error){if(!["42P01","PGRST205","PGRST204"].includes(error.code??""))console.warn("[store-media-slots] optional projection unavailable",error.code??"read_failed");return new Map<string,ProjectedMediaSlot[]>();}
    for(const row of data??[]){
     if(!batch.includes(row.product_id))continue;
     const slot=projectMediaSlotRow(row,process.env.SUPABASE_URL);if(!slot)continue;
     const list=map.get(row.product_id)??[];list.push(slot);map.set(row.product_id,list);
    }
    if((data??[]).length<250)break;
    if(offset===9750){console.warn("[store-media-slots] projection cap exceeded");return new Map<string,ProjectedMediaSlot[]>();}
   }
  }
 }catch{console.warn("[store-media-slots] optional projection unavailable");return new Map<string,ProjectedMediaSlot[]>();}
 return new Map([...map].map(([id,slots])=>[id,readMediaSlotProjection(slots)]));
}
