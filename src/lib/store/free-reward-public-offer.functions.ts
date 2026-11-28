import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { publicFreeRewardOfferSchema } from "./free-reward-public-offer";

export const getPublicFreeRewardOffer = createServerFn({ method: "GET" })
 .inputValidator(z.object({product_id:z.string().uuid()}).strict())
 .handler(async ({data})=>{
  try {
   const {getPublicStoreClient}=await import("@/lib/store-public-client.server");
   const client=getPublicStoreClient();
   // Public catalog credential, never an administrative client.
   const result=await client.rpc("store_public_free_reward_offer_v1" as never,{p_source:data.product_id} as never);
   if(result.error)return null;
   const offer=publicFreeRewardOfferSchema.safeParse(result.data);
   return offer.success?offer.data:null;
  }catch{return null;}
 });
