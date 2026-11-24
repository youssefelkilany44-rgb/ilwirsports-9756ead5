import {getPublicStoreClient} from "@/lib/store-public-client.server";
import {readPublicMediaSlots} from "./product-media-slots-reader.server";
import {attachCartMedia,cartMediaProductIds} from "./cart-media-projection";
export async function decorateOwnedCartMedia<T extends Parameters<typeof cartMediaProductIds>[0][number]>(rows:T[]):Promise<T[]>{
 const ids=cartMediaProductIds(rows);
 if(!ids.length)return rows;
 try{
  const slots=await readPublicMediaSlots(getPublicStoreClient(),ids);
  return attachCartMedia(rows,slots);
 }catch{
  // Optional artwork must not make an already-owned cart unavailable.
  return rows;
 }
}
