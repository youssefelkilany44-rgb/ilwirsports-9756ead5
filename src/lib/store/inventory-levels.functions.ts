import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { inventoryLevelsInput, lowStockInput } from "./inventory-levels";
export const getInventoryLevels=createServerFn({method:"GET"})
 .middleware([requireSupabaseAuth]).inputValidator((raw:unknown)=>inventoryLevelsInput.parse(raw))
 .handler(async({data,context})=>{
   const {readInventoryLevels}=await import("./inventory-levels.server");
   return readInventoryLevels(context.userId,data);
 });
export const getLowStock=createServerFn({method:"GET"})
 .middleware([requireSupabaseAuth]).inputValidator((raw:unknown)=>lowStockInput.parse(raw))
 .handler(async({data,context})=>{
   const {readInventoryLevels}=await import("./inventory-levels.server");
   return readInventoryLevels(context.userId,data,true);
 });
