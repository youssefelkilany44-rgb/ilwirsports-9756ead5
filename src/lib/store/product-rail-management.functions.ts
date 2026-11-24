import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {productRailReadSchema,productRailCommandSchema,bulkProductRailInput} from "./product-rail-policy";
export const getProductRailManagement=createServerFn({method:"GET"}).middleware([requireSupabaseAuth])
 .inputValidator((raw:unknown)=>productRailReadSchema.parse(raw))
 .handler(async({data,context})=>(await import("./product-rail-management.server")).readProductRailManagement(context.userId,data.product_id));
export const confirmProductRailManagement=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator((raw:unknown)=>productRailCommandSchema.parse(raw))
 .handler(async({data,context})=>(await import("./product-rail-management.server")).manageProductRails(context.userId,data));

export const manageBulkProductRailManagement=createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator((raw:unknown)=>bulkProductRailInput.parse(raw))
 .handler(async({data,context})=>(await import("./product-rail-management.server")).manageBulkProductRails(context.userId,data));
