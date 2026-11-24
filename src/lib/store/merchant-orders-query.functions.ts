import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { merchantOrderQuerySchema, type MerchantOrderQueryInput } from "./merchant-order-query";
// POST keeps authorized customer search terms outside URL strings.
export const listMerchantOrdersFiltered=createServerFn({method:"POST"})
  .middleware([requireSupabaseAuth])
  .inputValidator((raw:MerchantOrderQueryInput|undefined)=>merchantOrderQuerySchema.parse(raw??{}))
  .handler(async({context,data})=>{
    const {readMerchantOrdersFiltered}=await import("./merchant-orders-query.server");
    return readMerchantOrdersFiltered(context.userId,data);
  });
