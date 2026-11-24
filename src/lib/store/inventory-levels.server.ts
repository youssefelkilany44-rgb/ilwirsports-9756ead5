import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertStaff, STORE_WRITE_ROLES } from "@/lib/staff-guard.server";
import { inventoryLevelsInput,lowStockInput,inventoryPage } from "./inventory-levels";

export async function readInventoryLevels(actorId:string,raw:unknown,lowStock=false) {
  await assertStaff(actorId,STORE_WRITE_ROLES);
  const input=lowStock?lowStockInput.parse(raw):inventoryLevelsInput.parse(raw);
  const threshold=lowStock?lowStockInput.parse(raw).threshold:null;
  let query=supabaseAdmin.from("product_variants")
    .select("id,product_id,sku,size,color,stock,reserved,products!inner(id,title,product_kind,preorder,is_active,status,fulfillment_type,inventory_policy,billing_model,delivery_method,payment_policy,archived_at,draft_of,catalog_visible)")
    .eq("products.product_kind","physical").order("id",{ascending:true}).limit(input.limit+1);
  if(input.product_id)query=query.eq("product_id",input.product_id);
  if(input.cursor)query=query.gt("id",input.cursor);
  const {data,error}=await query;
  if(error||!Array.isArray(data))throw new Error("Inventory read unavailable");
  return inventoryPage(data,input.limit,threshold);
}
